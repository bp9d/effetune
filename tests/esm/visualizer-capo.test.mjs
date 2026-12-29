import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { capoChordName, NoteTextDisplay } from '../../js/visualizer/visualizer-note-text.js';
import { createDefaultLayout, createItem, decodeLayoutShare, encodeLayoutShare, layoutCapo, normalizeParams,
    withCapo } from '../../js/visualizer/visualizer-model.js';
import { VisualizerSources } from '../../js/visualizer/visualizer-sources.js';
import { VisualizerView } from '../../js/visualizer/visualizer-view.js';
import { createFakeDocument } from '../helpers/fake-dom.mjs';

function loadNotePlugin() {
    const window = {};
    vm.runInNewContext(readFileSync(new URL('../../plugins/analyzer/note_spectrogram.js', import.meta.url), 'utf8'),
        { window, PluginBase: class {}, console, performance });
    return window.NoteSpectrogramPlugin;
}

const capoItem = (position, id = 'capo') => Object.assign(createItem('capo', id), { params: normalizeParams('capo', { position }) });

test('Capo names the chord shape with the spelling of the lowered key', () => {
    const Note = loadNotePlugin();
    for (const [name, key, capo, expected] of [
        ['A#', 10, 3, 'G'], ['A#/D', 10, 3, 'G/B'], ['Fm7', 17, 1, 'Em7'], ['C', 0, 1, 'B'],
        ['D#', 3, 5, 'B♭'], ['F#m7b5', 7, 2, 'Em7b5'], ['C', 255, 12, 'C'], ['G#', null, 1, 'G'],
        ['A#', 10, 0, 'B♭'], ['A#', 10, null, 'B♭'], ['', 0, 3, '']
    ]) assert.equal(capoChordName(Note, name, key, capo), expected, `${name}, key ${key}, capo ${capo}`);
});

test('The Chord item lowers its name but keeps the sounding root for Note Colors, and Key is unchanged', () => {
    const previous = globalThis.window;
    globalThis.window = { NoteSpectrogramPlugin: loadNotePlugin() };
    try {
        const drawn = [];
        const display = Object.assign(new NoteTextDisplay(), {
            canvas: { width: 100, height: 50 }, ctx: { clearRect() {} },
            snapshot: { localKey: 10, confirmed: { name: 'A#', root: 10 } },
            displayOptions: { textType: 'chord', capo: 3, drawText: (_ctx, text, root) => drawn.push([text, root]) }
        });
        display.drawGraph();
        display.displayOptions.textType = 'key';
        display.drawGraph();
        assert.deepEqual(drawn, [['G', 10], ['B♭ major', 10]]);
    } finally { globalThis.window = previous; }
});

test('The frontmost Capo item overrides every Guitar without changing its stored setting', () => {
    const guitar = createItem('guitar', 'guitar');
    guitar.params.cp = 5;
    assert.equal(layoutCapo({ items: [guitar] }), null);
    assert.equal(withCapo(guitar, null), guitar);
    const layout = { ...createDefaultLayout(), items: [capoItem(2, 'back'), guitar, capoItem(0, 'front')] };
    assert.equal(layoutCapo(layout), 0);
    assert.equal(withCapo(guitar, 0).params.cp, 0);
    assert.equal(guitar.params.cp, 5);
    assert.equal(normalizeParams('capo', { position: 99 }).position, 12);
    assert.deepEqual(decodeLayoutShare(encodeLayoutShare(layout)).items.map(item => item.params.position ?? item.params.cp), [2, 5, 0]);
});

test('Guitar analysis follows the Capo item', () => {
    const oldWindow = globalThis.window, oldDocument = globalThis.document;
    globalThis.window = {};
    globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
    try {
        let published;
        const sources = new VisualizerSources({ telemetryHub: { subscribe: () => () => {} },
            setVisualizerSources(value) { published = value; } });
        sources.setVisible(true);
        const guitar = createItem('guitar', 'guitar');
        sources.setLayout({ items: [guitar] });
        const open = published[0].params.mn;
        sources.setLayout({ items: [guitar, capoItem(4)] });
        assert.equal(published.length, 1);
        assert.equal(published[0].params.mn, open + 4);
    } finally { globalThis.window = oldWindow; globalThis.document = oldDocument; }
});

function setupView(position) {
    const document = createFakeDocument(), createElement = document.createElement.bind(document);
    document.createElement = tag => Object.assign(createElement(tag), {
        removeAttribute(name) { delete this.attributes[name]; },
        remove() { this.parentNode?.removeChild(this); },
        insertBefore(child) { this.children.push(child); child.parentNode = this; return child; }
    });
    let saves = 0;
    const view = Object.assign(Object.create(VisualizerView.prototype), {
        uiManager: { audioPlayer: null, getPlaybackTarget: () => null, t: key => key },
        editor: { open: false }, layout: { items: [capoItem(position)] }, showControls() {}, changed() { saves++; },
        canvas: { style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) },
        renderer: { playbackItemAt: (_layout, x) => x < .3 ? { id: 'capo', action: 'capo', step: -1 }
            : x > .7 ? { id: 'capo', action: 'capo', step: 1 } : null }
    });
    view.createPlaybackControls(document.createElement('div'));
    const click = clientX => {
        const event = { clientX, clientY: 50, button: 0 };
        view.beginPlaybackInteraction(event);
        // A frame between press and release must keep the press.
        view.syncPlaybackControls();
        return view.activatePlaybackControl(event);
    };
    return { view, click, position: () => view.layout.items[0].params.position, saves: () => saves };
}

test('Capo buttons work with nothing to play, stop at both ends, and stay inactive in Edit', () => {
    const { view, click, position, saves } = setupView(11);
    assert.equal(view.playback().available, false);
    assert.equal(click(90), true);
    assert.equal(position(), 12);
    assert.equal(click(90), true, 'A button at its limit still consumes the click');
    assert.deepEqual([position(), saves()], [12, 1]);
    click(10);
    assert.deepEqual([position(), saves()], [11, 2]);
    assert.equal(click(50), false);
    view.editor.open = true;
    assert.equal(click(10), false);
    assert.equal(position(), 11);
});

test('Keyboard users can adjust the capo through its range control', async () => {
    const { view, position } = setupView(3);
    view.syncPlaybackControls();
    const range = view.playbackButtons.get('capo');
    assert.deepEqual([range.type, range.min, range.max, range.value], ['range', '0', '12', '3']);
    await range.dispatchEvent('focus', {});
    view.syncPlaybackControls();
    assert.equal(view.playback().focusedId, 'capo');
    range.value = '4';
    await range.dispatchEvent('change', {});
    assert.equal(position(), 4);
});
