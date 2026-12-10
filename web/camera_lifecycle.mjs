export function createCameraOperationGate() {
  let generation = 0;
  return {
    begin() { return ++generation; },
    invalidate() { generation++; },
    isCurrent(token) { return token === generation; }
  };
}

export function shouldStopCameraOnBackground(stream, starting) {
  return Boolean(stream || starting);
}
