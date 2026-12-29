import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { chromium } from 'playwright';
import { visualizer3dDependencies } from '../helpers/visualizer-analyzer-script.mjs';

test('Capo buttons follow the drawn item through flips and transforms, and can be hidden', async () => {
    const browser = await chromium.launch({ headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1000, height: 620 } });
        await page.addScriptTag({ content: visualizer3dDependencies });
        for (const file of ['visualizer-model', 'visualizer-effects', 'visualizer-text', 'visualizer-capo', 'visualizer-renderer']) {
            await page.addScriptTag({ content: readFileSync(new URL(`../../js/visualizer/${file}.js`, import.meta.url), 'utf8')
                .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '') });
        }
        const result = await page.evaluate(() => {
            const canvas = createLayer(960, 540); document.body.appendChild(canvas);
            const renderer = new VisualizerRenderer(canvas), sources = { getModulators: () => ({}), getFrame: () => null };
            const item = createItem('capo', 'capo');
            item.rect = { x: .2, y: .3, w: .4, h: .15 };
            const layout = { ...createDefaultLayout(), items: [item] };
            const draw = () => renderer.draw(layout, sources, null, 0, { playback: { available: false } });
            const steps = () => [.03, .5, .97].map(ratio => {
                const state = renderer.layers.get('capo');
                const point = state.hitTransform?.inverse().transformPoint({ x: state.canvas.width * ratio, y: state.canvas.height / 2 });
                return point ? renderer.playbackItemAt(layout, point.x / canvas.width, point.y / canvas.height)?.step ?? null : null;
            });
            draw();
            const zero = renderer.layers.get('capo').canvas.toDataURL(), plain = steps();
            const screenLeft = renderer.playbackItemAt(layout, .22, .375)?.step;
            item.params.position = 3; draw();
            const changed = renderer.layers.get('capo').canvas.toDataURL() !== zero;
            item.flipX = true; draw();
            const flippedLeft = renderer.playbackItemAt(layout, .22, .375)?.step;
            item.effects = [normalizeEffect({ type: 'transform', angle: 20, offsetX: 10 })]; draw();
            const transformed = steps();
            item.params.showButtons = false; draw();
            return { plain, screenLeft, changed, flippedLeft, transformed, hidden: steps() };
        });
        assert.deepEqual(result, { plain: [-1, null, 1], screenLeft: -1, changed: true, flippedLeft: 1,
            transformed: [-1, null, 1], hidden: [null, null, null] });
    } finally { await browser.close(); }
});
