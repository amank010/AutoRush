import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyGpu, shortGpu, detectDeviceTier } from './deviceTier.js';

const tier = (r, o) => classifyGpu(r, o).tier;

describe('device tier (sky reflections on by default only where it will run well)', () => {
  it('knows fast phones by their GPU', () => {
    assert.equal(tier('Adreno (TM) 740', { mobile: true, memory: 8, cores: 8 }), 'high');
    assert.equal(tier('Adreno (TM) 750', { mobile: true }), 'high');
    assert.equal(tier('Adreno (TM) 830', { mobile: true }), 'high');
    assert.equal(tier('Adreno (TM) 660', { mobile: true }), 'high');
    assert.equal(tier('Mali-G715', { mobile: true, memory: 8 }), 'high');
    assert.equal(tier('Immortalis-G720', { mobile: true }), 'high');
    assert.equal(tier('Samsung Xclipse 940', { mobile: true }), 'high');
  });

  it('keeps it off on ordinary phones', () => {
    assert.equal(tier('Adreno (TM) 610', { mobile: true, memory: 4 }), 'low');
    assert.equal(tier('Adreno (TM) 619', { mobile: true }), 'low');
    assert.equal(tier('Adreno (TM) 710', { mobile: true }), 'low');
    assert.equal(tier('Mali-G57 MC2', { mobile: true }), 'low');
    assert.equal(tier('Mali-G78', { mobile: true, memory: 4 }), 'low');
    assert.equal(tier('PowerVR Rogue GE8320', { mobile: true }), 'low');
    // a fast GPU with too little memory
    assert.equal(tier('Adreno (TM) 740', { mobile: true, memory: 2 }), 'low');
  });

  it('knows fast computers', () => {
    assert.equal(tier('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002560) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
    assert.equal(tier('ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 (0x00001F82) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
    assert.equal(tier('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'), 'high');
    assert.equal(tier('ANGLE (AMD, AMD Radeon RX 6600 (0x000073FF) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
    assert.equal(tier('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
    assert.equal(tier('NVIDIA GeForce GTX 980, or similar'), 'high'); // (Firefox)
  });

  it('keeps it off on office laptops and software rendering', () => {
    assert.equal(tier('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'low');
    assert.equal(tier('ANGLE (NVIDIA, NVIDIA GeForce MX250 (0x00001D13) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'low');
    assert.equal(tier('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'low');
    assert.equal(tier('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)'), 'low');
  });

  it("doesn't guess when the GPU is hidden: off, the player can turn it on", () => {
    assert.equal(tier('Apple GPU', { mobile: true }), 'unknown'); // (Safari: every iPhone)
    assert.equal(tier('WebKit WebGL'), 'unknown');
    assert.equal(tier(''), 'unknown');
  });

  it('names the GPU without the driver noise', () => {
    assert.equal(shortGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU (0x00002560) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'NVIDIA GeForce RTX 3060 Laptop GPU');
    assert.equal(shortGpu('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'), 'Apple M2');
    assert.equal(shortGpu('Adreno (TM) 740'), 'Adreno 740');
  });

  it('reads the GPU from a WebGL context, and survives one that throws', () => {
    const gl = { RENDERER: 1, getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 2 }), getParameter: (p) => (p === 2 ? 'Adreno (TM) 740' : 'WebKit WebGL') };
    assert.equal(detectDeviceTier(gl, { deviceMemory: 8, hardwareConcurrency: 8 }, true).tier, 'high');
    const broken = { getExtension: () => { throw new Error('lost'); } };
    assert.equal(detectDeviceTier(broken, {}, false).tier, 'unknown');
  });
});
