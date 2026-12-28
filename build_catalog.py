#!/usr/bin/env python3
"""CINEMASH catalog builder — CC0 Wikidata SPARQL -> catalog.json

Fetches purely factual movie metadata (title, release year, genres, director,
lead cast) from Wikidata (CC0 1.0 Public Domain Dedication).
Zero TMDB, zero IMDb, zero copyrighted posters or dialogue quotes.
"""
import json
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import date

ENDPOINT = "https://qlever.cs.uni-freiburg.de/api/wikidata"
HEADERS = {
    "Accept": "application/sparql-results+json",
    "User-Agent": "CinemashCatalogBuilder/2.0 (https://github.com/sdrPrime/cinemash-catalog)",
}

GENRE_MAP = {
    "action": "Action",
    "adventure": "Adventure",
    "animation": "Animation",
    "animated": "Animation",
    "biographical": "Biography",
    "biography": "Biography",
    "biopic": "Biography",
    "comedy": "Comedy",
    "crime": "Crime",
    "detective": "Crime",
    "gangster": "Crime",
    "heist": "Crime",
    "drama": "Drama",
    "family": "Family",
    "children": "Family",
    "fantasy": "Fantasy",
    "history": "History",
    "historical": "History",
    "horror": "Horror",
    "slasher": "Horror",
    "musical": "Musical",
    "music": "Musical",
    "mystery": "Mystery",
    "romance": "Romance",
    "romantic": "Romance",
    "science fiction": "Sci-Fi",
    "sci-fi": "Sci-Fi",
    "cyberpunk": "Sci-Fi",
    "thriller": "Thriller",
    "suspense": "Thriller",
    "war": "War",
    "western": "Western",
}


def sparql(query, retries=4):
    url = ENDPOINT + "?" + urllib.parse.urlencode({"query": query, "format": "json"})
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS, method="GET")
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))["results"]["bindings"]
        except Exception as e:
            if attempt == retries - 1:
                raise
            print(f"SPARQL retry {attempt+1}: {e}", file=sys.stderr)
            time.sleep(2 ** attempt)


def qid(uri):
    return uri.rsplit("/", 1)[-1] if uri else ""


def norm_genre(label):
    if not label:
        return None
    low = label.lower()
    for k, v in GENRE_MAP.items():
        if k in low:
            return v
    return None


def clean_title(t):
    t = t.strip()
    if re.match(r"^Q\d+$", t):
        return None
    t = re.sub(r"\s*\([^)]*film[^)]*\)\s*$", "", t, flags=re.I).strip()
    alnum = re.findall(r"[A-Za-z0-9]", t)
    if len(alnum) < 2 or len(t) > 36:
        return None
    if any(ord(c) > 0x024F and c not in "’‘–—·" for c in t):
        return None
    t = t.replace("’", "'").replace("‘", "'").replace("–", "-").replace("—", "-").replace("·", "-")
    t = "".join(c for c in unicodedata.normalize("NFKD", t) if not unicodedata.combining(c))
    t = re.sub(r"[^A-Za-z0-9 ':!?,&.\-]", "", t).strip()
    t = re.sub(r"\s+", " ", t)
    if len(re.findall(r"[A-Za-z0-9]", t)) < 2:
        return None
    return t.upper()


def fetch_industry(ind, country_qid, lang_qid, min_sitelinks, min_year, limit_films):
    print(f"[{ind}] Fetching films (country={country_qid}, lang={lang_qid}, sitelinks>={min_sitelinks})...")
    q_base = f"""
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?film ?filmLabel (MIN(YEAR(?date)) AS ?year) (SAMPLE(?sl) AS ?sitelinks) WHERE {{
  ?film wdt:P31 wd:Q11424 .
  ?film wdt:P495 wd:{country_qid} .
  ?film wdt:P364 wd:{lang_qid} .
  ?film wdt:P577 ?date .
  ?film wikibase:sitelinks ?sl .
  ?film rdfs:label ?filmLabel .
  FILTER(LANG(?filmLabel) = "en")
  FILTER(?sl >= {min_sitelinks})
  FILTER(YEAR(?date) >= {min_year} && YEAR(?date) <= 2026)
}}
GROUP BY ?film ?filmLabel
ORDER BY DESC(?sitelinks)
LIMIT {limit_films}
"""
    rows = sparql(q_base)
    films = {}
    for r in rows:
        q = qid(r["film"]["value"])
        t = clean_title(r["filmLabel"]["value"])
        if not t:
            continue
        try:
            y = int(r["year"]["value"])
            sl = int(r["sitelinks"]["value"])
        except Exception:
            continue
        if y < min_year or y > 2026:
            continue
        films[q] = {
            "id": q,
            "t": t,
            "i": ind,
            "y": y,
            "sl": sl,
            "g": [],
            "dir": None,
            "hero": None,
            "her": None,
        }
    print(f"[{ind}] Base films kept: {len(films)}")

    qids = list(films.keys())
    for start in range(0, len(qids), 150):
        chunk = qids[start:start + 150]
        vals = " ".join(f"wd:{q}" for q in chunk)

        q_dg = f"""
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?film ?dirLabel ?genreLabel WHERE {{
  VALUES ?film {{ {vals} }}
  OPTIONAL {{
    ?film wdt:P57 ?dir .
    ?dir rdfs:label ?dirLabel .
    FILTER(LANG(?dirLabel) = "en")
  }}
  OPTIONAL {{
    ?film wdt:P136 ?genre .
    ?genre rdfs:label ?genreLabel .
    FILTER(LANG(?genreLabel) = "en")
  }}
}}
"""
        for r in sparql(q_dg):
            q = qid(r["film"]["value"])
            m = films.get(q)
            if not m:
                continue
            if "dirLabel" in r and not m["dir"]:
                dl = r["dirLabel"]["value"].strip()
                if dl and not re.match(r"^Q\d+$", dl):
                    m["dir"] = dl
            if "genreLabel" in r:
                ng = norm_genre(r["genreLabel"]["value"])
                if ng and ng not in m["g"] and len(m["g"]) < 3:
                    m["g"].append(ng)

        q_cast = f"""
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
SELECT ?film ?actorLabel ?gender ?asl WHERE {{
  VALUES ?film {{ {vals} }}
  ?film wdt:P161 ?actor .
  ?actor wdt:P21 ?gender .
  FILTER(?gender IN (wd:Q6581097, wd:Q6581072))
  ?actor wikibase:sitelinks ?asl .
  ?actor rdfs:label ?actorLabel .
  FILTER(LANG(?actorLabel) = "en")
}}
"""
        best_m = {}
        best_f = {}
        for r in sparql(q_cast):
            q = qid(r["film"]["value"])
            al = r["actorLabel"]["value"].strip()
            if not al or re.match(r"^Q\d+$", al):
                continue
            g = qid(r["gender"]["value"])
            try:
                asl = int(r["asl"]["value"])
            except Exception:
                asl = 0
            if g == "Q6581097":
                if q not in best_m or asl > best_m[q][0]:
                    best_m[q] = (asl, al)
            elif g == "Q6581072":
                if q not in best_f or asl > best_f[q][0]:
                    best_f[q] = (asl, al)
        for q, (_, name) in best_m.items():
            if q in films:
                films[q]["hero"] = name
        for q, (_, name) in best_f.items():
            if q in films:
                films[q]["her"] = name

        time.sleep(0.1)

    out = []
    seen_titles = set()
    for m in sorted(films.values(), key=lambda x: -x["sl"]):
        if m["t"] in seen_titles:
            continue
        clue_count = sum(1 for k in ("dir", "hero", "her") if m[k]) + (1 if m["g"] else 0)
        if clue_count < 2:
            continue
        seen_titles.add(m["t"])
        out.append({
            "t": m["t"],
            "i": ind,
            "y": m["y"],
            "g": m["g"] or ["Drama"],
            "d": "M",
            "hero": m["hero"],
            "her": m["her"],
            "dir": m["dir"],
            "id": m["id"],
        })
    n = len(out)
    for idx, item in enumerate(out):
        item["d"] = "E" if idx < int(n * 0.25) else ("M" if idx < int(n * 0.65) else "H")
    print(f"[{ind}] Final curated films: {len(out)} (E={sum(x['d']=='E' for x in out)}, M={sum(x['d']=='M' for x in out)}, H={sum(x['d']=='H' for x in out)})")
    return out


def main():
    hollywood = fetch_industry("H", "Q30", "Q1860", min_sitelinks=26, min_year=1975, limit_films=2600)
    bollywood = fetch_industry("B", "Q668", "Q1568", min_sitelinks=6, min_year=1970, limit_films=1000)
    movies = bollywood + hollywood
    out = {
        "generated": date.today().isoformat(),
        "source": "Wikidata (CC0 1.0 Public Domain Dedication)",
        "license": "CC0-1.0",
        "count": len(movies),
        "movies": movies,
    }
    with open("catalog.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Wrote catalog.json: {len(movies)} movies ({len(bollywood)} Bollywood, {len(hollywood)} Hollywood)")


if __name__ == "__main__":
    main()
