import { describe, expect, it } from 'vitest';
import { publicAddress, validateTarget } from '../src/security.js';
import { validateJob } from '../src/capture.js';
import type { CaptureJob } from '../../shared-types/src/index.js';

const policy = { allowedPrivateOrigins: new Set<string>() };
const job: CaptureJob = { id:'job',lease_token:'lease',attempt:1,build_id:'build',diff_id:'diff',url:'https://example.com',viewport_width:1280,viewport_height:720,threshold:0,ready_selector:'#ready',mask_selectors:[],baseline_url:null,navigation_timeout_ms:30000,readiness_timeout_ms:15000 };

describe('capture security boundaries', () => {
  it.each(['127.0.0.1','10.1.1.1','172.16.0.1','192.168.1.1','169.254.169.254','0.0.0.0','100.64.0.1','::1','fe80::1','fc00::1','::ffff:127.0.0.1'])('blocks reserved address %s', (address) => {
    expect(publicAddress(address)).toBe(false);
  });
  it('allows public addresses', () => {
    expect(publicAddress('1.1.1.1')).toBe(true);
    expect(publicAddress('2606:4700:4700::1111')).toBe(true);
  });
  it('rejects DNS answers containing any private address', async () => {
    await expect(validateTarget('https://example.com', policy, async () => [{address:'1.1.1.1'}, {address:'127.0.0.1'}])).rejects.toThrow('Private');
  });
  it('revalidates each resolution for rebinding defense', async () => {
    await expect(validateTarget('https://example.com', policy, async () => [{address:'1.1.1.1'}])).resolves.toBeInstanceOf(URL);
    await expect(validateTarget('https://example.com', policy, async () => [{address:'169.254.169.254'}])).rejects.toThrow();
  });
  it.each(['file:///etc/passwd','http://user:secret@example.com','http://example.com:22','http://example.com/#secret'])('rejects forbidden URL %s', async (url) => {
    await expect(validateTarget(url, policy)).rejects.toThrow();
  });
  it('allows only an exact configured local fixture origin', async () => {
    const local = { allowedPrivateOrigins: new Set(['http://fixture:8080']) };
    await expect(validateTarget('http://fixture:8080/', local)).resolves.toBeInstanceOf(URL);
    await expect(validateTarget('http://fixture:8081/', local)).rejects.toThrow();
  });
  it('rejects resource-exhausting dimensions and timeouts', () => {
    expect(() => validateJob({...job, viewport_width:10000})).toThrow('Viewport');
    expect(() => validateJob({...job, navigation_timeout_ms:300000})).toThrow('timeout');
  });
});
