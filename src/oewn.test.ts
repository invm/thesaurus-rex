import assert from "node:assert/strict";
import test from "node:test";
import { parseOewn, splitDefinition, unescapeXml } from "./oewn.ts";

// Shaped after the real file: entries first, synsets later, antonyms pointing both ways.
const FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<LexicalResource>
  <Lexicon id="oewn" version="2024">
    <LexicalEntry id="oewn-good-a">
      <Lemma writtenForm="Good" partOfSpeech="a"/>
      <Sense id="oewn-good__3.00.00.." synset="oewn-001-a">
        <SenseRelation relType="antonym" target="oewn-bad__3.00.00.."/>
      </Sense>
      <Sense id="oewn-good__3.00.01.." synset="oewn-002-a"/>
    </LexicalEntry>
    <LexicalEntry id="oewn-bad-a">
      <Lemma writtenForm="bad" partOfSpeech="a"/>
      <Sense id="oewn-bad__3.00.00.." synset="oewn-003-a">
        <SenseRelation relType="antonym" target="oewn-good__3.00.00.."/>
        <SenseRelation relType="similar" target="oewn-awful__3.00.00.."/>
      </Sense>
    </LexicalEntry>
    <LexicalEntry id="oewn-hood-n">
      <Lemma writtenForm="&apos;hood" partOfSpeech="n"/>
      <Sense id="oewn--ap-hood__1.14.01.." synset="oewn-004-n"/>
    </LexicalEntry>
    <Synset id="oewn-001-a" members="oewn-good-a" partOfSpeech="a">
      <Definition>having desirable qualities</Definition>
      <Definition>an alternate wording that should be ignored</Definition>
    </Synset>
    <Synset id="oewn-002-a" members="oewn-good-a" partOfSpeech="a">
      <Definition>morally admirable</Definition>
    </Synset>
    <Synset id="oewn-003-a" members="oewn-bad-a" partOfSpeech="a">
      <Definition>having undesirable qualities</Definition>
    </Synset>
    <Synset id="oewn-004-n" members="oewn-hood-n" partOfSpeech="n">
      <Definition>a neighborhood &amp; its people</Definition>
    </Synset>
  </Lexicon>
</LexicalResource>`;

const parsed = () => parseOewn(FIXTURE.split("\n"));

test("unescapeXml handles named and numeric entities", () => {
  assert.equal(unescapeXml("rock &amp; roll"), "rock & roll");
  assert.equal(unescapeXml("&apos;hood"), "'hood");
  assert.equal(unescapeXml("&#8216;to&#8217;"), "‘to’");
});

test("definitions collect per lemma, first wording per synset, POS tagged", async () => {
  const { definitions } = await parsed();
  assert.deepEqual(definitions.get("good"), [
    "a\thaving desirable qualities",
    "a\tmorally admirable",
  ]);
  assert.deepEqual(definitions.get("'hood"), [
    "n\ta neighborhood & its people",
  ]);
  assert.equal(definitions.has("Good"), false, "lemmas are lowercased");
});

test("antonyms resolve through sense ids, both directions, ignoring other relations", async () => {
  const { antonyms } = await parsed();
  assert.deepEqual(antonyms.get("good"), ["bad"]);
  assert.deepEqual(antonyms.get("bad"), ["good"], "forward reference resolved");
  assert.equal(antonyms.has("awful"), false, "similar is not an antonym");
  assert.equal(antonyms.has("'hood"), false);
});

test("splitDefinition round-trips the POS tag", () => {
  assert.deepEqual(splitDefinition("n\ta neighborhood"), {
    pos: "n",
    text: "a neighborhood",
  });
});
