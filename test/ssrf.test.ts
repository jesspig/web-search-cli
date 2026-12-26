import { describe, test } from "node:test";
import { expect } from "./expect.ts";
import { isPrivateIp, UnsafeUrlError, validateRemoteUrl } from "../src/util/ssrf.ts";

describe("ssrf validation", () => {
  test("blocks private and loopback IPs", () => {
    for (const ip of ["127.0.0.1", "10.0.0.1", "192.168.1.1", "172.16.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fc00::1"]) {
      expect(isPrivateIp(ip)).toBe(true);
    }
    expect(isPrivateIp("93.184.216.34")).toBe(false);
  });

  test("rejects unsafe URLs", async () => {
    for (const url of ["file:///etc/passwd", "http://localhost/", "http://127.0.0.1/", "http://[::1]/"]) {
      await expect(validateRemoteUrl(url, false)).rejects.toBeInstanceOf(UnsafeUrlError);
    }
    const withCredentials = new URL("https://bun.sh/");
    withCredentials.username = "user";
    withCredentials.password = "token";
    await expect(validateRemoteUrl(withCredentials.href, false)).rejects.toBeInstanceOf(UnsafeUrlError);
  });

  test("accepts public http(s) URLs", async () => {
    const parsed = await validateRemoteUrl("https://bun.sh/docs", false);
    expect(parsed.hostname).toBe("bun.sh");
  });
});
