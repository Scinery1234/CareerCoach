"""The feature switches in features.js, read by the Python endpoints.

features.js is the one place to switch features on and off (see that file).
vercel.json ships it with every Python function. If it can't be read, a
feature counts as off, so a packaging mistake can never switch one on.
"""
import os
import re

_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "features.js")
_cache = None


def _flags():
    global _cache
    if _cache is None:
        try:
            with open(_PATH, encoding="utf-8") as f:
                src = f.read()
            body = re.search(r"FEATURES\s*=\s*\{([^}]*)\}", src).group(1)
            _cache = {k: v == "true" for k, v in re.findall(r"(\w+)\s*:\s*(true|false)", body)}
        except Exception:
            _cache = {}
    return _cache


def feature_on(key):
    """Matches featureOn in features.js: listed and false means off. Unreadable file: off."""
    flags = _flags()
    if not flags:
        return False
    return flags.get(key, True)
