import test from 'node:test';
import assert from 'node:assert/strict';
import {createCameraOperationGate} from '../web/camera_lifecycle.mjs';

test('camera operation token becomes stale after stop or a newer start',()=>{
  const gate=createCameraOperationGate();
  const first=gate.begin();
  assert.equal(gate.isCurrent(first),true);
  const second=gate.begin();
  assert.equal(gate.isCurrent(first),false);
  gate.invalidate();
  assert.equal(gate.isCurrent(second),false);
});
