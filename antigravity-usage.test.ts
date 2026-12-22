import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeAntigravityUsage, parseAgyUsageOutput } from "./antigravity-usage.ts";

const agyOutput = JSON.stringify({
  status: "SUCCESS",
  command: {
    name: "usage",
    data: {
      groups: [
        {
          name: "Gemini Models",
          buckets: [
            { id: "gemini-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.03, reset_time: "2026-12-27T15:51:43Z" },
            { id: "gemini-5h", name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 0.85, reset_time: "2026-12-22T23:39:21Z" },
          ],
        },
        {
          name: "Claude and GPT models",
          buckets: [
            { id: "3p-weekly", name: "Weekly Limit Remaining", window: "weekly", remaining_fraction: 0.99, reset_time: "2026-12-29T19:57:52Z" },
            { id: "3p-5h", name: "Five Hour Limit Remaining", window: "5h", remaining_fraction: 0.98, reset_time: "2026-12-23T00:57:52Z" },
            { id: "3p-off", name: "Disabled", window: "daily", disabled: true },
          ],
        },
      ],
    },
  },
});

test("agy usage output yields 5-hour and weekly windows for every group", () => {
  const summary = parseAgyUsageOutput(agyOutput);
  assert.ok(summary);
  const { usage } = normalizeAntigravityUsage(summary, null, "a@b.c");
  assert.equal(usage.status, "ok");
  assert.deepEqual(
    usage.windows.map(({ id, kind, usedPercent, resetsAt }) => ({ id, kind, usedPercent, resetsAt })),
    [
      { id: "gemini-weekly", kind: "weekly", usedPercent: 97, resetsAt: "2026-12-27T15:51:43Z" },
      { id: "gemini-5h", kind: "five-hour", usedPercent: 15, resetsAt: "2026-12-22T23:39:21Z" },
      { id: "3p-weekly", kind: "weekly", usedPercent: 1, resetsAt: "2026-12-29T19:57:52Z" },
      { id: "3p-5h", kind: "five-hour", usedPercent: 2, resetsAt: "2026-12-23T00:57:52Z" },
    ],
  );
});

test("agy usage output without quota buckets is rejected", () => {
  assert.equal(parseAgyUsageOutput("not json"), null);
  assert.equal(parseAgyUsageOutput(JSON.stringify({ status: "ERROR" })), null);
  assert.equal(
    parseAgyUsageOutput(JSON.stringify({ status: "SUCCESS", command: { name: "usage", data: { groups: [{ name: "Gemini Models", buckets: [] }] } } })),
    null,
  );
});

test("per-model Gemini quota is not labelled as the 5-hour window", () => {
  const { usage } = normalizeAntigravityUsage(
    { groups: [{ displayName: "Claude and GPT models", buckets: [{ bucketId: "3p-5h", window: "5h", remainingFraction: 0.5 }] }] },
    { buckets: [{ modelId: "gemini-3.8-flash-tiered", remainingFraction: 0.03, resetTime: "2026-12-27T15:51:43Z" }] },
    null,
  );
  assert.deepEqual(
    usage.windows.map(({ id, kind, label }) => ({ id, kind, label })),
    [
      { id: "3p-5h", kind: "five-hour", label: "Claude & GPT (5-hour window)" },
      { id: "gemini-model", kind: "custom", label: "Gemini" },
    ],
  );
});

test("Gemini summary buckets replace the per-model Gemini quota", () => {
  const { usage } = normalizeAntigravityUsage(
    parseAgyUsageOutput(agyOutput),
    { buckets: [{ modelId: "gemini-3.8-flash-tiered", remainingFraction: 0.03 }] },
    null,
  );
  assert.equal(usage.windows.some((window) => window.id === "gemini-model"), false);
});
