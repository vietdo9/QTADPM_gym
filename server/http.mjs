export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export async function readJson(request) {
  const contentType = request.headers['content-type'] || '';
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new HttpError(415, 'Yêu cầu phải gửi dữ liệu JSON.');
  }
  const charset = /;\s*charset\s*=\s*"?([^;"\s]+)"?/i.exec(contentType)?.[1];
  if (charset && charset.toLowerCase() !== 'utf-8') throw new HttpError(415, 'Dữ liệu JSON phải dùng mã hóa UTF-8.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({destroyOnReturn: false})) {
    size += chunk.length;
    if (size > 3_000_000) { request.resume(); throw new HttpError(413, 'Dữ liệu gửi lên quá lớn.'); }
    chunks.push(chunk);
  }
  try {
    const decoded = new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks));
    const value = JSON.parse(decoded);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
    return value;
  }
  catch { throw new HttpError(400, 'Dữ liệu JSON chưa hợp lệ.'); }
}

export function json(response, status, data) {
  response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(data));
}
