// Text-only views of Note Spectrogram telemetry, without allocating pitch histories.
const isNewer = (candidate, current) => {
    const delta = (candidate - current) >>> 0;
    return delta !== 0 && delta < 0x80000000;
};

// A capo raises the sounding pitch, so the shape to play is named that many semitones lower.
// Spelling follows the key lowered by the same amount.
export function capoChordName(Note, name, key, capo) {
    if (!capo || !name) return Note.chordName(name, key);
    const lower = pitch => (pitch - capo + 12) % 12;
    const names = Note.noteNamesForKey();
    const shape = name.replace(/(^|\/)([A-G]#?)/g, (_, prefix, note) => prefix + names[lower(names.indexOf(note))]);
    const known = Number.isInteger(key) && key >= 0 && key < 24;
    return Note.chordName(shape, known ? lower(key % 12) + (key < 12 ? 0 : 12) : key);
}

export class NoteTextDisplay {
    initializeDisplayState() {
        this.telemetrySource = null;
        this.activeGeneration = null;
        this.snapshot = null;
    }

    handleTelemetry(frame) {
        const Note = window.NoteSpectrogramPlugin;
        if (frame?.frameType === 32) {
            const snapshot = Note?.prototype.parseChordKeyTelemetryFrame(frame);
            if (!snapshot || snapshot.generation !== this.activeGeneration || frame.source !== this.telemetrySource ||
                (this.snapshot && !isNewer(snapshot.frameIndex, this.snapshot.frameIndex))) return;
            this.snapshot = snapshot;
            return;
        }
        const snapshot = Note?.prototype.parseTelemetryFrame(frame);
        if (!snapshot) return;
        if (frame.source !== this.telemetrySource) {
            this.initializeDisplayState();
            this.telemetrySource = frame.source;
        }
        if (this.activeGeneration === null || isNewer(snapshot.generation, this.activeGeneration)) {
            this.activeGeneration = snapshot.generation;
            this.snapshot = null;
        }
    }

    drawGraph() {
        const { width, height } = this.canvas;
        this.ctx.clearRect(0, 0, width, height);
        if (!this.snapshot) return;
        const Note = window.NoteSpectrogramPlugin;
        const { localKey, confirmed } = this.snapshot;
        const text = this.displayOptions.textType === 'key'
            ? Number.isInteger(localKey) && localKey >= 0 && localKey < 24 ? Note.keyName(localKey) : ''
            : capoChordName(Note, confirmed.name, localKey, this.displayOptions.capo);
        if (text) this.displayOptions.drawText(this.ctx, text,
            this.displayOptions.textType === 'key' ? localKey % 12 : confirmed.root);
    }
}
