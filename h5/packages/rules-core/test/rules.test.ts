import assert from "node:assert/strict";
import { decomposeHand, parseTile, score, validateHand } from "../src/index.ts";

const sevenPairs = ["m1", "m1", "m2", "m2", "m3", "m3", "m4", "m4", "m5", "m5", "m6", "m6", "m7", "m7"];

assert.equal(parseTile("E").id, "z1");
assert.equal(validateHand({ tiles: sevenPairs }).valid, true);
assert.equal(score({ tiles: sevenPairs, winType: "selfDraw" }).valid, true);
const sevenResult = score({ tiles: sevenPairs, winType: "selfDraw" });
assert.equal(sevenResult.totalFan, 89);
assert.deepEqual(sevenResult.patterns.map(p => p.name), ["连七对", "自摸"]);
assert.equal(sevenResult.meetsMinimum, true);
assert.equal(score({ tiles: [...sevenPairs.slice(0, 12), "m8", "m8"] }).totalFan, 48);

const regular = ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8", "m9", "s2", "s3", "s4", "p5", "p5"];
assert.ok(decomposeHand({ tiles: regular }).some((item) => item.kind === "regular"));
assert.equal(score({ tiles: regular }).valid, true);

const thirteenOrphans = ["m1", "m9", "s1", "s9", "p1", "p9", "E", "S", "W", "N", "C", "F", "P", "m1"];
const orphanResult = score({ tiles: thirteenOrphans });
assert.equal(orphanResult.valid, true);
assert.equal(orphanResult.patterns[0]?.id, "thirteenOrphans");
assert.equal(orphanResult.totalFan, 88);

assert.equal(score({ tiles: ["m1"] }).valid, false);
assert.equal(score({ tiles: [...sevenPairs, "m8"] }).valid, false);
assert.equal(score({ tiles: [...sevenPairs.slice(0, 12), "m8", "m9"] }).valid, false);

function hand(text: string) {
  return [...text.matchAll(/([1-9]+)([mspz])/g)].flatMap(([, ranks, suit]) => [...ranks].map(n => suit + n));
}

// Five independently reproduced double-counting cases from the audit.
for (const [tiles, points, excluded] of [
  ["11234555678999m", 25, "无字"],
  ["444m 555s 666p 456s 44p", 25, "断幺"],
  ["678m 789s 666p 999m 88p", 13, "无字"],
  ["123m 234s 444p 111m 22p", 13, "无字"],
  ["123m 456s 789p 234s 55m", 10, "无字"],
] as const) {
  const result = score({ tiles: hand(tiles) });
  assert.equal(result.totalFan, points, tiles);
  assert.ok(!result.patterns.some(p => p.name === excluded));
  assert.equal(result.explanations.length, result.patterns.length);
}

for (const rank of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
  const winningTile = "m" + rank;
  const result = score({ tiles: [...hand("1112345678999m"), winningTile], winningTile });
  assert.equal(result.patterns[0].name, "九莲宝灯");
  const terminal = result.patterns.find(p => p.name === "幺九刻")?.fan ?? 0;
  assert.equal(terminal, [2, 5, 8].includes(rank) ? 1 : 0, winningTile);
  assert.ok(!result.patterns.some(p => p.name === "清一色"));
  // The one and nine also allow 123 / 456 / 789 in the same suit.
  assert.equal(result.totalFan, 88 + terminal + ([1, 9].includes(rank) ? 16 : 0), winningTile);
}
const dragons = score({ tiles: hand("555666777z 111m 55s") });
assert.deepEqual(dragons.patterns.map(p => p.name), ["大三元", "碰碰和", "幺九刻", "缺一门"]);
assert.equal(dragons.patterns.find(p => p.name === "幺九刻")?.fan, 1);
const winds = score({ tiles: hand("111222333444z 55s"), seatWind: "E", roundWind: "S" });
assert.deepEqual(winds.patterns.map(p => p.name), ["大四喜", "混一色"]);
const withFlowers = score({ tiles: hand("111m 123s 789s 123p 22p"), flowers: 6 });
assert.equal(withFlowers.totalFan, 8);
assert.equal(withFlowers.meetsMinimum, false);

function kongHand(count: number, hidden: number) {
  const melds = ["m2", "p3", "s6", "s5"].map((tile, index) => ({
    type: index < count ? "gang" as const : "peng" as const,
    tiles: Array(index < count ? 4 : 3).fill(tile), open: index >= hidden,
  }));
  return { tiles: ["E", "E"], melds };
}
for (let count = 1; count <= 4; count++) {
  const input = kongHand(count, 0);
  assert.equal(validateHand(input).allTiles.length, 14 + count);
  assert.ok(score(input).valid);
  assert.ok(!validateHand({ ...input, tiles: ["E"] }).valid);
}
assert.equal(score(kongHand(4, 4)).totalFan, 152);
assert.equal(score(kongHand(4, 2)).totalFan, 90);
assert.equal(score(kongHand(4, 0)).totalFan, 88);
assert.ok(score(kongHand(2, 1)).patterns.some(p => p.name === "明暗杠" && p.fan === 5));
assert.ok(!score(kongHand(2, 2)).patterns.some(p => p.name === "双暗刻"));

console.log("rules-core tests passed");
