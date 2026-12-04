/*
 * Copyright 2025 VKrishna04
 * SPDX-License-Identifier: Apache-2.0
 * https://github.com/Life-Experimentalist/Eldritchify/blob/3be3aedb8b21c64f9d9a0a406f46473fee5ccec5/index.html
 *
 * Adapted for the Journal. A bundled OpenType font shapes the original
 * Eldritchify repertoire independently of the visible text's typeface.
 */

const CHARS_ABOVE = [
  "\u0300",
  "\u0301",
  "\u0302",
  "\u0303",
  "\u0304",
  "\u0305",
  "\u0306",
  "\u0307",
  "\u0308",
  "\u0309",
  "\u030A",
  "\u030B",
  "\u030C",
  "\u030D",
  "\u030E",
  "\u030F",
  "\u0310",
  "\u0311",
  "\u0312",
  "\u0313",
  "\u0314",
  "\u033D",
  "\u033E",
  "\u033F",
  "\u0340",
  "\u0341",
  "\u0342",
  "\u0343",
  "\u0344",
  "\u034A",
  "\u034B",
  "\u034C",
  "\u0350",
  "\u0351",
  "\u0352",
  "\u0357",
  "\u035B",
  "\u035C",
  "\u035D",
  "\u035E",
  "\u035F",
  "\u0360",
  "\u0361",
  "\u0362",
  "\u0363",
  "\u0364",
  "\u0365",
  "\u0366",
  "\u0367",
  "\u0368",
  "\u0369",
  "\u036A",
  "\u036B",
  "\u036C",
  "\u036D",
  "\u036E",
  "\u036F",
];

const CHARS_BELOW = [
  "\u0316",
  "\u0317",
  "\u0318",
  "\u0319",
  "\u031A",
  "\u031B",
  "\u031C",
  "\u031D",
  "\u031E",
  "\u031F",
  "\u0320",
  "\u0321",
  "\u0322",
  "\u0323",
  "\u0324",
  "\u0325",
  "\u0326",
  "\u0327",
  "\u0328",
  "\u0329",
  "\u032A",
  "\u032B",
  "\u032C",
  "\u032D",
  "\u032E",
  "\u032F",
  "\u0330",
  "\u0331",
  "\u0332",
  "\u0333",
  "\u0339",
  "\u033A",
  "\u033B",
  "\u033C",
  "\u0345",
  "\u0347",
  "\u0348",
  "\u0349",
  "\u034D",
  "\u034E",
  "\u0353",
  "\u0354",
  "\u0355",
  "\u0356",
  "\u0359",
  "\u035A",
];

const CHARS_MIDDLE = [
  "\u0334",
  "\u0335",
  "\u0336",
  "\u0337",
  "\u0338",
  "\u0346",
  "\u034F",
  "\u0358",
];

function getRandomChar(charList: readonly string[]): string {
  return charList[Math.floor(Math.random() * charList.length)];
}

export function eldritchify(inputText: string, craziness: number): string {
  const intensity = craziness / 100;
  const baseMinMarks = Math.floor(intensity * 8);
  const baseMaxMarks = Math.ceil(intensity * 35);
  let outputText = "";

  for (const char of inputText) {
    outputText += char;
    if (/[\r\n\t\p{M}]/u.test(char)) continue;

    const isUpperCase = char === char.toUpperCase() && char !== char.toLowerCase();
    const multiplier = char === " " ? 0.7 : (isUpperCase ? 1.5 : 1);
    const minMarks = Math.floor(baseMinMarks * multiplier);
    const maxMarks = Math.ceil(baseMaxMarks * multiplier);
    const numMarks = minMarks + Math.floor(Math.random() * (maxMarks - minMarks + 1));

    for (let i = 0; i < numMarks; i++) {
      const position = Math.random();
      if (position < 0.45) outputText += getRandomChar(CHARS_ABOVE);
      else if (position < 0.85) outputText += getRandomChar(CHARS_BELOW);
      else outputText += getRandomChar(CHARS_MIDDLE);
    }
  }

  return outputText;
}

export function inkClusters(markedText: string) {
  return Array.from(markedText.matchAll(/(\P{M})(\p{M}*)/gu), ([, letter, marks]) => {
    const supportedMarks = marks.replace(/[^\u0300-\u036F]/gu, "");
    // The ink font gives these two bases their real OpenType anchors and blank outlines.
    const carrier = letter !== letter.toLowerCase() ? "H" : "x";
    return { letter, ink: supportedMarks ? carrier + supportedMarks : "" };
  });
}
