import { MAX_CAPO } from './visualizer-model.js';
import { drawStyledText } from './visualizer-text.js';

// Returns the width of the button at each end, in the item's untransformed canvas coordinates.
export function drawCapo(ctx, item, w, h, scale, paint, focused = false) {
    const { position, label, showButtons } = item.params;
    const button = showButtons ? Math.min(h, w / 3) : 0;
    ctx.save();
    ctx.translate(button, 0);
    drawStyledText(ctx, `${label || 'Capo'} ${position}`, item.style, Math.max(1, w - button * 2), h, scale, paint);
    ctx.restore();
    if (button) for (const step of [-1, 1]) {
        const x = step < 0 ? button / 2 : w - button / 2, y = h / 2, radius = button * .38, arm = radius * .45;
        ctx.save();
        ctx.fillStyle = ctx.strokeStyle = paint;
        const opacity = position === (step < 0 ? 0 : MAX_CAPO) ? .35 : 1;
        ctx.globalAlpha = opacity * .18;
        ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = opacity;
        ctx.lineWidth = Math.max(scale, radius * .14); ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - arm, y); ctx.lineTo(x + arm, y);
        if (step > 0) { ctx.moveTo(x, y - arm); ctx.lineTo(x, y + arm); }
        ctx.stroke();
        ctx.restore();
    }
    if (focused) {
        ctx.save();
        ctx.lineWidth = 3 * scale; ctx.strokeStyle = paint;
        ctx.setLineDash([4 * scale, 3 * scale]);
        ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, Math.max(1, w - ctx.lineWidth), Math.max(1, h - ctx.lineWidth));
        ctx.restore();
    }
    return button;
}
