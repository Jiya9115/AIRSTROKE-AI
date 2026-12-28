import type { Doc, DrawObject, Point } from '../../types';
import { outline } from './geometry';
import { arrowHead, penOutline, renderDocument, sprayDots } from './render';

const n = (v: number) => Math.round(v * 10) / 10;
const path = (p: Point[]) =>
  `M${p.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}${p.length === 1 ? 'l0.01 0' : ''}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function element(o: DrawObject): string {
  const color = esc(o.color);
  const line = (d: string, width: number, extra = '', opacity = o.opacity) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}" ${extra}/>`;
  if (o.type === 'text') {
    const spans = o.text
      .split('\n')
      .map((t, i) => `<tspan x="${n(o.x)}" y="${n(o.y + o.size * (0.9 + i * 1.25))}">${esc(t)}</tspan>`)
      .join('');
    return `<text font-family="Inter, sans-serif" font-size="${n(o.size)}" fill="${color}" opacity="${o.opacity}">${spans}</text>`;
  }
  if (o.type === 'image') {
    return `<image href="${esc(o.src)}" x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}" preserveAspectRatio="none" opacity="${o.opacity}"/>`;
  }
  if (o.type === 'shape') {
    const open = o.shape === 'line' || o.shape === 'arrow';
    let out = line(path(outline(o)), o.size);
    if (o.fill && !open) out = out.replace('fill="none"', `fill="${color}"`);
    if (o.shape === 'arrow') out += line(path(arrowHead(o.points[0], o.points[1], o.size)), o.size);
    return out;
  }
  switch (o.brush) {
    case 'pen':
      return `<g fill="${color}" opacity="${o.opacity}"><path d="${path(penOutline(o.points, o.size))}Z"/><circle cx="${n(o.points[0][0])}" cy="${n(o.points[0][1])}" r="${n(o.size / 2)}"/></g>`;
    case 'spray': {
      const r = Math.max(0.7, o.size / 12);
      const dots = sprayDots(o).map(([x, y]) => `M${n(x - r)} ${n(y - r)}h${n(2 * r)}v${n(2 * r)}h${n(-2 * r)}z`);
      return `<path d="${dots.join('')}" fill="${color}" opacity="${o.opacity}"/>`;
    }
    case 'marker':
      return line(path(o.points), o.size * 1.7).replace('linecap="round"', 'linecap="square"');
    case 'highlighter':
      return line(path(o.points), o.size * 3, '', o.opacity * 0.38).replace('linecap="round"', 'linecap="butt"');
    case 'pencil':
      return line(path(o.points), Math.max(1, o.size * 0.7), '', o.opacity * 0.85);
    case 'neon':
      return (
        line(path(o.points), o.size, `style="filter:drop-shadow(0 0 ${n(o.size)}px ${color})"`) +
        line(path(o.points), Math.max(1, o.size * 0.35)).replace(`stroke="${color}"`, 'stroke="#fff"')
      );
    default:
      return line(path(o.points), o.size);
  }
}

export function toSvg(doc: Doc): string {
  const defs: string[] = [];
  const layers = doc.layers
    .filter((l) => l.visible)
    .map((layer, li) => {
      let content = '';
      layer.objects.forEach((o, oi) => {
        if (o.type === 'stroke' && o.brush === 'eraser') {
          // An eraser removes only what was drawn before it, so mask the content so far.
          const id = `erase-${li}-${oi}`;
          defs.push(
            `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${doc.width}" height="${doc.height}"><rect width="100%" height="100%" fill="#fff"/><path d="${path(o.points)}" fill="none" stroke="#000" stroke-width="${n(o.size * 3)}" stroke-linecap="round" stroke-linejoin="round"/></mask>`,
          );
          content = `<g mask="url(#${id})">${content}</g>`;
        } else content += element(o);
      });
      return `<g id="${esc(layer.id)}" opacity="${layer.opacity}">${content}</g>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}"><defs>${defs.join('')}</defs><rect width="100%" height="100%" fill="${esc(doc.background)}"/>${layers}</svg>`;
}

export function download(data: Blob | string, filename: string) {
  const url = typeof data === 'string' ? data : URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  if (typeof data !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ExportFormat = 'png' | 'jpg' | 'svg' | 'pdf';

export async function exportDocument(doc: Doc, format: ExportFormat, name: string) {
  const file = `${name.replace(/[^\p{L}\p{N} _-]/gu, '') || 'artwork'}.${format}`;
  if (format === 'svg') return download(new Blob([toSvg(doc)], { type: 'image/svg+xml' }), file);
  const canvas = await renderDocument(doc);
  if (format === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({
      orientation: doc.width >= doc.height ? 'landscape' : 'portrait', unit: 'px',
      format: [doc.width, doc.height], hotfixes: ['px_scaling'],
    });
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, doc.width, doc.height, undefined, 'FAST');
    return pdf.save(file);
  }
  canvas.toBlob((blob) => blob && download(blob, file), format === 'png' ? 'image/png' : 'image/jpeg', 0.93);
}
