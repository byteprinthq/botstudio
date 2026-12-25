"""scripts/bot-words.txt, one line for each sentence of the bot, becomes resources/bot/js/words/<language>.json."""
import json, os, re, sys
here = os.path.dirname(os.path.abspath(__file__))
codes = ["en", "ar", "de", "fr", "es", "ru", "zh-Hans"]
words = {c: {} for c in codes}; bad = []
for at, line in enumerate(open(os.path.join(here, "bot-words.txt"), encoding="utf8"), 1):
    parts = line.rstrip("\n").split("|")
    if len(parts) != 8 or not all(p.strip() for p in parts): bad.append(f"line {at}: {len(parts) - 1} languages"); continue
    key, *texts = parts
    if key in words["en"]: bad.append(f"line {at}: {key} twice")
    for code, text in zip(codes, texts):
        if sorted(re.findall(r"\{\w+\}", text)) != sorted(re.findall(r"\{\w+\}", texts[0])): bad.append(f"{key} {code}: other names than English")
        if re.search("[—–→·]", text): bad.append(f"{key} {code}: a sign we do not use")
        if key.startswith(("command.", "option.")) and len(text) > 100: bad.append(f"{key} {code}: longer than 100")
        words[code][key] = text
if bad: sys.exit("\n".join(bad))
for code in codes:
    with open(os.path.join(here, "..", "resources", "bot", "js", "words", f"{code}.json"), "w", encoding="utf8", newline="\n") as file:
        json.dump(words[code], file, ensure_ascii=False, indent=4); file.write("\n")
print(len(words["en"]), "sentences in", len(codes), "languages")
