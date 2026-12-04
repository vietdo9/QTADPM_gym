export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function readJson(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) {
    throw new HttpError(415, 'Yêu cầu phải gửi dữ liệu JSON.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({destroyOnReturn: false})) {
    size += chunk.length;
    if (size > 3_000_000) { request.resume(); throw new HttpError(413, 'Dữ liệu gửi lên quá lớn.'); }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
    return value;
  }
  catch { throw new HttpError(400, 'Dữ liệu JSON chưa hợp lệ.'); }
}

export function json(response, status, data) {
  response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(data));
}
