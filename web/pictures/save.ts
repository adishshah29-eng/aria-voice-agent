// Receives pictures from the studio page and saves them for the website. For your own computer only.
import { createServer } from 'node:http';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const FOLDER = path.join(import.meta.dirname, '../public/pictures');
const PAGE = 'http://localhost:5173';

createServer(async (request, response) => {
  response.setHeader('Access-Control-Allow-Origin', PAGE);
  const name = request.url?.slice(1) ?? '';
  const allowed = /^(landscape|portrait|talk|small)\/[a-z0-9]+$/.test(name);
  if (request.method !== 'POST' || request.headers.origin !== PAGE || !allowed) {
    response.writeHead(400).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  await writeFile(path.join(FOLDER, `${name}.webp`), Buffer.concat(chunks));
  response.end();
}).listen(3999, '127.0.0.1', () => console.log('Ready to save pictures.'));
