import { describe, expect, it } from "vitest";
import { normalizeTopics, normalizeUrl } from "../services/problems";

describe("normalizeUrl", () => {
  it.each([
    ["lowercases the host", "https://LeetCode.COM/problems/two-sum", "https://leetcode.com/problems/two-sum"],
    ["drops a trailing slash", "https://leetcode.com/problems/two-sum/", "https://leetcode.com/problems/two-sum"],
    ["drops the fragment", "https://leetcode.com/problems/two-sum#top", "https://leetcode.com/problems/two-sum"],
    ["drops a slash and a fragment together", "https://leetcode.com/a/#b", "https://leetcode.com/a"],
    ["turns a bare host path into no path", "https://leetcode.com/", "https://leetcode.com"],
    ["leaves a bare host alone", "https://leetcode.com", "https://leetcode.com"],
    ["keeps the query string", "https://x.com/p/?a=1&b=2#f", "https://x.com/p?a=1&b=2"],
    ["keeps the query on a bare host", "https://x.com/?a=1", "https://x.com?a=1"],
    ["keeps the case of the path", "https://x.com/Two-Sum", "https://x.com/Two-Sum"],
    ["trims surrounding whitespace", "  https://x.com/a  ", "https://x.com/a"],
    ["drops a default port", "http://x.com:80/a", "http://x.com/a"],
    ["keeps a non-default port", "https://x.com:8443/a", "https://x.com:8443/a"],
    ["accepts http", "http://x.com/a", "http://x.com/a"],
  ])("%s", (_name, input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it("maps differently written forms of the same link to one value", () => {
    const forms = ["https://X.com/a/", "https://x.com/a#frag", "HTTPS://x.com/a"];
    expect(new Set(forms.map(normalizeUrl)).size).toBe(1);
  });

  it.each([["ftp://x.com/a"], ["javascript:alert(1)"], ["mailto:a@b.com"], ["not a url"], ["/relative/path"], [""]])(
    "returns null for %j",
    (input) => {
      expect(normalizeUrl(input)).toBeNull();
    },
  );
});

describe("normalizeTopics", () => {
  it("trims and lowercases", () => {
    expect(normalizeTopics(["  Arrays ", "DP"])).toEqual(["arrays", "dp"]);
  });

  it("de-duplicates after normalizing, keeping first occurrence order", () => {
    expect(normalizeTopics(["Graph", "dp", " graph ", "DP", "trees"])).toEqual(["graph", "dp", "trees"]);
  });

  it("returns an empty list unchanged", () => {
    expect(normalizeTopics([])).toEqual([]);
  });

  it("keeps a blank topic as an empty string so validation can reject it", () => {
    expect(normalizeTopics(["  ", "dp"])).toEqual(["", "dp"]);
  });
});
