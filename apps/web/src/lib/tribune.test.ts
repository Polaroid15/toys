import { expect, it } from "vitest";
import { inviteLink, readInvitation } from "./tribune.js";

it("round-trips links without passing tokens or unrelated start parameters", () => {
  const origin = "http://localhost:3000",
    slug = "test-track",
    code = "123ABC123DEF";
  const web = new URL(inviteLink(origin, slug, code, ""));
  expect(readInvitation(web.hash, "")).toEqual({ slug, code });
  for (const app of ["https://t.me/ExampleBot", "https://t.me/ExampleBot/race"]) {
    const tg = new URL(inviteLink(origin, slug, code, app));
    expect(readInvitation("", tg.searchParams.get("startapp") ?? "")).toEqual({ slug, code });
  }
  expect(readInvitation("#/party/test-track/INVALID", "ref_code")).toBeNull();
  expect(readInvitation("#/party/test-track/123ABC123DEF/more", "")).toBeNull();
});
