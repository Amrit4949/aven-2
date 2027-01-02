import { start } from './pasteKit.mjs';
const kit = await start();
const { page } = kit;
const styles = `.o{font:15px Archivo,sans-serif;color:rgb(30,30,30)} .o strong{font-weight:800} .o mark{background:#ffe98f;color:inherit} .o mark[data-hl=green]{background:#bfeec8} .o mark[data-hl=blue]{background:#c9e0ff}`;
const body = `<h2>A made-up head</h2><p>Plain <strong>bold words</strong> and <mark>yellow words</mark> then <mark data-hl="green">green <strong>both</strong></mark> and <mark data-hl="blue">blue</mark>.</p><ul><li><p><mark><strong>Term</strong></mark>: meaning</p></li></ul>`;
const grab = async (pick) => {
  await page.evaluate(([css, html, pick]) => {
    document.getElementById('old')?.remove();
    const box = document.createElement('div');
    box.id = 'old'; box.className = 'o';
    box.setAttribute('style', 'position:fixed;inset:50px;background:#fff;z-index:9999;user-select:text');
    const s = document.createElement('style'); s.textContent = css; document.head.append(s);
    box.innerHTML = html; document.body.append(box);
    const r = document.createRange();
    if (pick === 'all') r.selectNodeContents(box);
    else if (pick === 'mark') r.selectNodeContents(box.querySelector('mark').firstChild);
    else if (pick === 'bold') r.selectNodeContents(box.querySelector('strong').firstChild);
    else if (pick === 'part') { r.setStart(box.querySelector('p').firstChild, 2); r.setEnd(box.querySelectorAll('mark')[1].firstChild, 3); }
    else if (pick === 'term') r.selectNodeContents(box.querySelector('li strong').firstChild);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    document.execCommand('copy');
  }, [styles, body, pick]);
  await kit.wait(200);
  return kit.app.evaluate(async ({ clipboard }) => {
    const [item] = await clipboard.read();
    const get = async (t) => (item?.types.includes(t) ? await (await item.getType(t)).text() : '');
    return [await get('text/html'), await get('text/plain')];
  });
};
for (const pick of ['all', 'mark', 'bold', 'part', 'term']) {
  const [h, t] = await grab(pick);
  console.log('=== ' + pick, '\n' + h, '\n--- text:', JSON.stringify(t));
}
await kit.end();
