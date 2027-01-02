// node design/build.mjs -> design/palette.html, one file with every approved mockup.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const here = new URL('./', import.meta.url), read = (f) => readFileSync(new URL(f, here), 'utf8');
const pictures = new URL('../demo/pictures/', here);
const IMG = Object.fromEntries(readdirSync(pictures).filter((f) => f.endsWith('.webp')).map((f) => [f.slice(0, -5), 'data:image/webp;base64,' + readFileSync(new URL(f, pictures)).toString('base64')]));
const found = JSON.parse(read('found.json')), data = (v) => JSON.stringify(v).replaceAll('<', '\\u003c');
const parts = readdirSync(new URL('parts/', here)).sort().map((f) => `{\n${read('parts/' + f)}\n}`).join('\n');
writeFileSync(new URL('palette.html', here), `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Assist: дизайн-палітра</title><style>
:root{color-scheme:light dark}body{margin:0;font-family:Inter,'Segoe UI',system-ui,sans-serif}#page{max-width:1000px;margin:auto}section{margin:0 0 34px}h2{font-size:18px;font-weight:700;letter-spacing:-.02em;margin:0 0 3px;color:var(--foreground,CanvasText)}section>p{margin:0 0 12px;font-size:13.5px;line-height:1.4;color:var(--muted-foreground,GrayText)}
</style></head><body><div id="page"></div><script>
const SHARED=${data(read('tokens.css') + read('ice.css'))},IMG=${data(IMG)},BAKED=${data(found.baked)},TR=${data(found.trailers)};
${read('ice.js')}
${read('common.js')}
${parts}
</script></body></html>
`);
