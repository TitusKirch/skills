#!/usr/bin/env python3
import argparse
import json
from pathlib import Path
import re


ENGLISH_RULES = {
    "filler": re.compile(r"\b(?:in\s+order\s+to|please\s+note\s+that|it\s+is\s+worth\s+noting|basically|simply)\b", re.I),
    "voice": re.compile(r"\b(?:is|are|was|were|be|been)\s+(?:\w+(?:ed|en)|built|made|run|set|shown|written)\s+by\b", re.I),
    "tense": re.compile(r"\b(?:you|it|this|that|they|we)\s+will\s+(?!not\b)\w+", re.I),
}
INTERNAL_PATH = re.compile(r"(?<![\w/])(?:[\w.-]+/)*internal/[\w./-]+\b|\binternal::[\w:]+\b")
PRIVATE_SYMBOL = re.compile(r"(?<![\w/])[_#][a-zA-Z]\w*\b")
FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
INLINE_CODE = re.compile(r"(?<!`)(`+)(?!`)(.+?)(?<!`)\1(?!`)")
LINK = re.compile(r"!?\[([^\[\]]+)\](?:\([^\n]*?\)|\[[^\]]*\])")
BLOCK_SYNTAX = re.compile(r"^ {0,3}(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)")
NON_PROSE = re.compile(r"^(?:::[\w-]*\s*(?:\{.*\})?|\[[^\]]+\]:.*|[|].*[|]\s*|(?:[-=_*]\s*){3,})$")
SENTENCE = re.compile(r"[^\s].*?(?:[.!?]+(?=\s|$)|[。！？]+|$)", re.S)
WORD = re.compile(r"[^\W_]+(?:[’'-][^\W_]+)*", re.UNICODE)


def report(path, line, rule, text):
    print(json.dumps(dict(path=path, line=line, rule=rule, text=" ".join(text.split())), ensure_ascii=False))


def page_source(page):
    lines = page.read_text(encoding="utf-8-sig").splitlines()
    if not lines or lines[0].strip() != "---":
        return [], enumerate(lines, 1)
    end = next((index for index, line in enumerate(lines[1:], 1) if line.strip() in ("---", "...")), None)
    if end is None:
        return [], enumerate(lines, 1)

    fields = []
    for index in range(1, end):
        field = re.fullmatch(r"(title|description):\s*(\S.*)", lines[index])
        if field and field[2][0] not in "|>":
            fields.append((field[1], index + 1, field[2].strip("\"'")))
    return fields, enumerate(lines[end + 1:], end + 2)


def prose_lines(lines):
    fence = None
    comment = False
    for number, line in lines:
        line = re.sub(r"^(?: {0,3}> ?)+", "", line)
        marker = FENCE.match(line)
        if fence:
            if marker and marker[1][0] == fence[0] and len(marker[1]) >= len(fence) and not marker[2].strip():
                fence = None
            continue
        if marker and not comment:
            fence = marker[1]
            yield number, ""
            continue
        if line.startswith(("    ", "\t")) and not comment:
            yield number, ""
            continue
        visible = []
        while line:
            start, sep, rest = line.partition("-->" if comment else "<!--")
            if not comment:
                visible.append(start)
            if not sep:
                break
            comment = not comment
            line = rest
        text = " ".join(visible).strip()
        if NON_PROSE.fullmatch(text) or re.fullmatch(r"\[![A-Z]+\]", text):
            yield number, ""
            continue
        block = BLOCK_SYNTAX.match(text)
        if block:
            yield number, ""
            text = text[block.end():]
        text = LINK.sub(r"\1", text)
        yield number, re.sub(r"<https?://[^>]+>|https?://\S+|</?[A-Za-z][^>]*>", "", text)


def load_glossary(file):
    entries = json.loads(file.read_text(encoding="utf-8")) if file else []
    if not isinstance(entries, list):
        raise ValueError("glossary must contain a JSON array")
    if not entries:
        report(None, None, "glossary-missing", "No authoritative glossary spellings supplied.")
    terms = {}
    for entry in entries:
        if not isinstance(entry, dict) or not all(isinstance(entry.get(key), str) and entry[key].strip() for key in ("term", "source")):
            raise ValueError("each glossary entry requires a term and source")
        spelling = entry.get("spelling")
        variants = entry.get("variants", [])
        if spelling is not None and (not isinstance(spelling, str) or not spelling.strip()):
            raise ValueError(f"invalid spelling for {entry['term']}")
        if not isinstance(variants, list) or not all(isinstance(value, str) and value.strip() for value in variants):
            raise ValueError(f"invalid variants for {entry['term']}")
        terms.setdefault(entry["term"], []).append((spelling, entry["source"], variants))

    glossary = []
    for term, sources in sorted(terms.items()):
        spellings = {spelling for spelling, _, _ in sources if spelling is not None}
        if not spellings:
            evidence = ", ".join(sorted({source for _, source, _ in sources}))
            report(None, None, "glossary-missing", f"{term}: no spelling ({evidence})")
        elif len(spellings) > 1:
            evidence = {f"{spelling} ({source})" for spelling, source, _ in sources if spelling is not None}
            report(None, None, "glossary-conflict", f"{term}: {', '.join(sorted(evidence))}")
        else:
            canonical = spellings.pop()
            forms = {canonical, *(variant for _, _, variants in sources for variant in variants)}
            matches = "|".join(r"\s+".join(map(re.escape, form.split())) for form in sorted(forms, key=lambda form: (-len(form), form)))
            glossary.append((canonical, re.compile(rf"(?<!\w)(?:{matches})(?!\w)", re.I)))
    return glossary


def lint_paragraph(path, lines, english, glossary):
    numbers, parts = zip(*lines)
    paragraph = "\n".join(parts)
    internal = [(match.start(), match.group()) for match in INTERNAL_PATH.finditer(paragraph)]
    for code in INLINE_CODE.finditer(paragraph):
        internal.extend((code.start(2) + match.start(), match.group()) for match in PRIVATE_SYMBOL.finditer(code[2]))
    for offset, symbol in sorted(internal):
        report(path, numbers[paragraph.count("\n", 0, offset)], "internal-symbol", symbol)
    prose = INLINE_CODE.sub(lambda match: re.sub(r"[^\n]", " ", match.group()), paragraph)
    if english:
        for rule, pattern in ENGLISH_RULES.items():
            for match in pattern.finditer(prose):
                report(path, numbers[prose.count("\n", 0, match.start())], rule, match.group())
    for sentence in SENTENCE.finditer(prose):
        if too_long(sentence.group(), 30, 180):
            report(path, numbers[prose.count("\n", 0, sentence.start())], "sentence-length", sentence.group())
    if too_long(prose, 100, 600):
        report(path, numbers[0], "paragraph-length", prose)
    for canonical, pattern in glossary:
        for match in pattern.finditer(prose):
            spelling = " ".join(match.group().split())
            if spelling != canonical:
                report(path, numbers[prose.count("\n", 0, match.start())], "glossary-spelling", f"{spelling} → {canonical}")


def too_long(text, word_limit, letter_limit):
    return len(WORD.findall(text)) > word_limit or sum(char.isalpha() for char in text) > letter_limit


def is_english(language):
    return re.match(r"(?:en(?:[-_]|$)|english\b)", language.strip(), re.I) is not None


def main():
    parser = argparse.ArgumentParser(description="Report documentation prose findings as JSON lines.")
    parser.add_argument("docs", type=Path)
    parser.add_argument("--language", required=True)
    parser.add_argument("--title-language")
    parser.add_argument("--locale", action="append", default=[])
    parser.add_argument("--glossary", type=Path)
    args = parser.parse_args()
    if not args.docs.is_dir():
        parser.error(f"documentation root is not a directory: {args.docs}")
    try:
        glossary = load_glossary(args.glossary)
    except (OSError, ValueError) as error:
        parser.error(str(error))

    english = is_english(args.language)
    english_title = is_english(args.title_language or args.language)
    for page in sorted(args.docs.rglob("*.md")):
        relative = page.relative_to(args.docs)
        if any(part.startswith(".") or part in ("_assets", "99.adr") for part in relative.parts):
            continue
        if relative.parts[0] in args.locale or page.is_symlink():
            continue
        path = relative.as_posix()
        fields, body = page_source(page)
        for field, line, text in fields:
            lint_paragraph(path, [(line, text)], english_title if field == "title" else english, glossary)
        paragraph = []
        for line, text in prose_lines(body):
            if text.strip():
                paragraph.append((line, text))
            elif paragraph:
                lint_paragraph(path, paragraph, english, glossary)
                paragraph = []
        if paragraph:
            lint_paragraph(path, paragraph, english, glossary)


if __name__ == "__main__":
    main()
