"""Build an in-memory reference corpus for scripts/crosscheck.ts."""

import hashlib
import json
import os
from pathlib import Path
import random
import sys
import tempfile

try:
    import tiktoken
except ImportError:
    sys.exit("请在 Python 虚拟环境中安装 tiktoken==0.14.0，详见 README.md")


def load_encodings(names):
    # Reuse the installed rank files. tiktoken verifies its own expected SHA-256
    # when loading them from its standard URL-keyed cache.
    ranks = Path("node_modules/gpt-tokenizer/data")
    with tempfile.TemporaryDirectory() as tmp:
        os.environ["TIKTOKEN_CACHE_DIR"] = tmp
        for name in names:
            url = f"https://openaipublic.blob.core.windows.net/encodings/{name}.tiktoken"
            key = hashlib.sha1(url.encode()).hexdigest()
            (Path(tmp) / key).write_bytes((ranks / f"{name}.tiktoken").read_bytes())
        return {name: tiktoken.get_encoding(name) for name in names}


def corpus(examples):
    yield from examples.items()
    yield "whitespace", "a\t   b\r\n    c\n\n"
    yield "code", "const π = 1_024;"
    yield "unicode", "中👩🏽‍💻e\u0301"
    yield "marker", "<|endoftext|>\n"
    yield "contract", "I'm １２３４!"

    # Mix scripts, emoji, punctuation and exact whitespace reproducibly.
    words = [
        'CamelCase', 'get_HTTP_response', "don't", "We're testing", "I'll explain.",
        "shouldn't", 'NASA', 'BPE', 'Ça marche?', 'café',
        'é', 'a\u200bb', '你好，世界！', '语言模型', '解释：',
        '模型', '输入文本', '谢谢。', '自然语言处理（NLP）', 'こんにちは、世界！',
        '今日は良い天気です', '안녕하세요', '여러분', 'التعلّم', 'مرحبا',
        '中文 English 混写', 'नमस्ते दुनिया', 'صباح الخير', 'ไทย', 'Спасибо',
        'Привет, мир!', 'İstanbul', 'Straße', '🥹', '😀',
        '👩🏽\u200d💻', '🏳️\u200d🌈', '🧑🏻\u200d🚀', '👋', '🐈\u200d⬛',
        '🍎', '🇨🇳', '🇺🇸', '🧑🏿\u200d🤝\u200d🧑🏽', '🤔?',
        '✨', '👨\u200d👩\u200d👧\u200d👦', '<|fim_middle|>', '<|endoftext|>', '<|endofprompt|>',
        '<|im_start|>user', '# 概要', '*text*', '---', '### ',
        '| -- |', 'foo(bar)', 'if (i > 5) {', 'answer?.map(x => x.name)', 'const data = [',
        'Math.PI', 'return null;', '3.14', '１２３４', '1.23e-10',
        '2026-12-12', '123_456', '12345678901234567890', '√(2) × π ≈ 4.4429', '(-10%)',
        '{}', 'https://example.org/foo?x=1&name=你好', '</li>', '</div>', './foo/bar',
        '€29.99', 'ASAP', 'v2.1.3', 'foo_bar', '[]',
        '0xA0BB', '«é»', '!!!', ':)', '🚀',
    ]
    separators = [
        ' ', '', '', ' ', ' ', '\n', '\r\n', '\n\n', '  ', '    ',
        '\t', '\t\t', ' / ', ', ', '...', '\u3000', '·', ' > ', ' \n ', '\xa0',
        ' – ', '\r', '; ',
    ]
    rng = random.Random(20261212)
    for i in range(1000):
        parts = [rng.choice(words) + rng.choice(separators) for _ in range(rng.randrange(2, 28))]
        if i % 4 == 0:
            parts.insert(0, rng.choice(separators))
        if i % 7 == 0:
            parts.append(rng.choice(separators) * rng.randrange(3, 30))
        if i % 9 == 0:
            parts = ["```ts\n", *parts, "\n```\n"]
        if i % 11 == 0:
            parts = [json.dumps({"label": "中文", "data": parts}, ensure_ascii=False)]
        yield f"seed-{i}", "".join(parts)

    edges = [
        "", "\ufeff🙂\t\n你好，世界！🏳️‍🌈 🐉 \x00 \ud800\ud801\udc42\udc00 \ufffd\r\n",
        "A\ufeffB", "A\u0085B", "A\n\u2028B", "1\u0085,", "A\r\n\r\n\n\n",
        "   \t\t\r  \n ", "💬\r\n ", "   ".join(["test", "\u00a0", "\ufeff", "", ""]),
        "a" * 5000, "1234" * 2000, "说你好" * 1000, " " * 300, "<|endoftext|> " * 10,
    ]
    for i, text in enumerate(edges):
        yield f"edge-{i}", text


def main():
    config = json.loads(sys.argv[1])
    encodings = load_encodings(config["encodings"])
    for label, text in corpus(config["examples"]):
        row = {"label": label, "text": text}
        for name, encoding in encodings.items():
            ids = encoding.encode_ordinary(text)
            row[name] = {
                "ids": ids,
                "bytes": [list(encoding.decode_single_token_bytes(token)) for token in ids],
            }
        print(json.dumps(row, separators=(",", ":")))


if __name__ == "__main__":
    main()
