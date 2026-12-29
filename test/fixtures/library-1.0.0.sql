-- A library made by Aven 1.0.0, from made-up notes (test/fixtures/release.mts). Never edited.
PRAGMA foreign_keys = OFF;
CREATE TABLE spaces    (id TEXT PRIMARY KEY, name TEXT NOT NULL, position REAL NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER) STRICT;
CREATE TABLE notebooks (id TEXT PRIMARY KEY, name TEXT NOT NULL, spaceId TEXT, position REAL NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER) STRICT;
CREATE TABLE notes (
    id TEXT PRIMARY KEY, notebookId TEXT NOT NULL REFERENCES notebooks(id),
    title TEXT NOT NULL DEFAULT '', doc TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', has TEXT NOT NULL DEFAULT ' ', cover TEXT,
    kind TEXT NOT NULL DEFAULT 'note', source TEXT, page TEXT NOT NULL DEFAULT '{}',
    pinnedAt INTEGER, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, trashedAt INTEGER,
    rev INTEGER NOT NULL DEFAULT 1) STRICT;
CREATE TABLE tags      (path TEXT PRIMARY KEY, position REAL NOT NULL DEFAULT 0) STRICT, WITHOUT ROWID;
CREATE TABLE note_tags (noteId TEXT NOT NULL REFERENCES notes(id), tag TEXT NOT NULL, PRIMARY KEY (tag, noteId)) STRICT, WITHOUT ROWID;
CREATE TABLE links     (fromId TEXT NOT NULL REFERENCES notes(id), toId TEXT NOT NULL, PRIMARY KEY (fromId, toId)) STRICT, WITHOUT ROWID;
CREATE TABLE tasks     (id TEXT PRIMARY KEY, noteId TEXT, text TEXT NOT NULL, dueOn TEXT, doneAt INTEGER, position REAL NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER) STRICT;
CREATE TABLE comments  (id TEXT PRIMARY KEY, noteId TEXT NOT NULL REFERENCES notes(id), quote TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, createdAt INTEGER NOT NULL, doneAt INTEGER) STRICT;
CREATE TABLE searches  (id TEXT PRIMARY KEY, name TEXT NOT NULL, query TEXT NOT NULL, position REAL NOT NULL, deletedAt INTEGER) STRICT;
CREATE TABLE files (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL, size INTEGER NOT NULL, width INTEGER, height INTEGER, seconds REAL, words TEXT NOT NULL DEFAULT '', data TEXT, createdAt INTEGER NOT NULL, readAt INTEGER, tries INTEGER NOT NULL DEFAULT 0, fixedAt INTEGER) STRICT;
CREATE TABLE note_files (noteId TEXT NOT NULL REFERENCES notes(id), fileId TEXT NOT NULL, PRIMARY KEY (noteId, fileId)) STRICT, WITHOUT ROWID;
CREATE TABLE versions (noteId TEXT NOT NULL REFERENCES notes(id), at INTEGER NOT NULL, title TEXT NOT NULL, doc BLOB NOT NULL, why TEXT NOT NULL, PRIMARY KEY (noteId, at)) STRICT, WITHOUT ROWID;
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
CREATE TABLE legacy (kind TEXT NOT NULL, oldId TEXT NOT NULL, newId TEXT, record TEXT NOT NULL, broughtAt INTEGER NOT NULL, rev INTEGER, PRIMARY KEY (kind, oldId)) STRICT, WITHOUT ROWID;
CREATE TABLE outbox (kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, id)) STRICT, WITHOUT ROWID;
CREATE VIRTUAL TABLE find USING fts5(noteId UNINDEXED, title, body, extra, tokenize = "unicode61 remove_diacritics 2 categories 'L* N* Co Mn Mc'", prefix = '2 3');
CREATE TABLE copied (kind TEXT NOT NULL, id TEXT NOT NULL, path TEXT NOT NULL, hash TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, id)) STRICT, WITHOUT ROWID;
CREATE TABLE ai_changes (
    id TEXT PRIMARY KEY, at INTEGER NOT NULL, app TEXT NOT NULL, action TEXT NOT NULL, noteId TEXT,
    what TEXT NOT NULL, undo TEXT NOT NULL, after BLOB, undoneAt INTEGER, undoneBy TEXT, door TEXT NOT NULL DEFAULT 'here', signin TEXT) STRICT;
INSERT INTO spaces (id, name, position, updatedAt, deletedAt) VALUES ('c5077879-fcba-46bf-b4a5-2bc93400def4', 'Prelims', 1, 1798524000000, NULL);
INSERT INTO spaces (id, name, position, updatedAt, deletedAt) VALUES ('54edb133-5de3-45cd-bb9f-2cb435890cdb', 'Mains', 2, 1798524000000, NULL);
INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt, deletedAt) VALUES ('inbox', 'Inbox', NULL, 0, 1798524000000, 1798524000000, NULL);
INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt, deletedAt) VALUES ('e7e927dc-30d3-4acc-91e9-b006cd4df9ac', 'Polity', 'c5077879-fcba-46bf-b4a5-2bc93400def4', 1, 1798524000000, 1798524000000, NULL);
INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt, deletedAt) VALUES ('c87c4bca-0f89-45c1-afa1-9597a4bc0bc1', 'Geography', 'c5077879-fcba-46bf-b4a5-2bc93400def4', 2, 1798524000000, 1798524000000, NULL);
INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt, deletedAt) VALUES ('acc0c785-0b3a-4a11-a9a4-1368c8ce3a72', 'Economy', 'c5077879-fcba-46bf-b4a5-2bc93400def4', 3, 1798524000000, 1798524000000, NULL);
INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt, deletedAt) VALUES ('0bc16f8f-97c2-4e8f-bc28-677cee438920', 'Ethics', '54edb133-5de3-45cd-bb9f-2cb435890cdb', 4, 1798524000000, 1798524000000, NULL);
INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt, deletedAt) VALUES ('1b06e563-d31b-49a5-9baf-888e1d131f61', 'Essay', '54edb133-5de3-45cd-bb9f-2cb435890cdb', 5, 1798524000000, 1798524000000, NULL);
INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt, deletedAt) VALUES ('e3047900-737c-45e4-ae3f-066bbd7bb188', 'Science & Tech', NULL, 6, 1798524000000, 1798524000000, NULL);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('a22e19e4-74dc-4001-a989-466fc6516e5b', 'e7e927dc-30d3-4acc-91e9-b006cd4df9ac', 'The Preamble', '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Why it matters"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Source of authority","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": the people of India, not a king and not the British Parliament"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Nature of the State","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": Sovereign, Socialist, Secular, Democratic, Republic"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Aims","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": Justice, Liberty, Equality, Fraternity"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Date of adoption","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": 26 November 1949"}]}]}]},{"type":"callout","attrs":{"kind":"tip"},"content":[{"type":"paragraph","content":[{"type":"text","text":"Remember","marks":[{"type":"bold"}]}]},{"type":"paragraph","content":[{"type":"text","text":"It was changed only once, by the 42nd Amendment (1976), which added "},{"type":"text","text":"Socialist, Secular and Integrity","marks":[{"type":"highlight","attrs":{"color":"green"}}]},{"type":"text","text":"."}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Is it a part of the Constitution?"}]},{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Case"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Year"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"What the Supreme Court said"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Berubari Union"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"1960"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Not a part of the Constitution"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Kesavananda Bharati"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"1973"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"A part of it; can be amended, but not its "},{"type":"text","text":"basic structure","marks":[{"type":"bold"}]}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"LIC of India"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"1995"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"An integral part of the Constitution"}]}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Words that are asked again and again"}]},{"type":"orderedList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Sovereign","marks":[{"type":"bold"}]},{"type":"text","text":": no outside power over India"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Republic","marks":[{"type":"bold"}]},{"type":"text","text":": the head of State is elected, not born to the post"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Fraternity","marks":[{"type":"bold"}]},{"type":"text","text":": the only word tied to the "},{"type":"text","text":"dignity of the individual","marks":[{"type":"italic"}]}]}]}]},{"type":"taskList","content":[{"type":"taskItem","attrs":{"checked":true},"content":[{"type":"paragraph","content":[{"type":"text","text":"Learn the order of the five words"}]}]},{"type":"taskItem","attrs":{"checked":false},"content":[{"type":"paragraph","content":[{"type":"text","text":"Write the Preamble once without looking"}]}]}]}]}', 'Why it matters
Source of authority: the people of India, not a king and not the British Parliament
Nature of the State: Sovereign, Socialist, Secular, Democratic, Republic
Aims: Justice, Liberty, Equality, Fraternity
Date of adoption: 26 November 1949
Remember
It was changed only once, by the 42nd Amendment (1976), which added Socialist, Secular and Integrity.
Is it a part of the Constitution?
Case
Year
What the Supreme Court said
Berubari Union
1960
Not a part of the Constitution
Kesavananda Bharati
1973
A part of it; can be amended, but not its basic structure
LIC of India
1995
An integral part of the Constitution
Words that are asked again and again
Sovereign: no outside power over India
Republic: the head of State is elected, not born to the post
Fraternity: the only word tied to the dignity of the individual
Learn the order of the five words
Write the Preamble once without looking', ' hl:yellow hl:green table todo open-todo ', NULL, 'note', NULL, '{}', 1798523760000, 1797746160000, 1798523760000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('74f008dd-2168-4753-91cc-0a68bd5f2a23', 'e7e927dc-30d3-4acc-91e9-b006cd4df9ac', 'Practice set 4: Polity', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Q1.","marks":[{"type":"bold"},{"type":"ink","attrs":{"id":"t11.5","color":"green","strokes":[{"tool":"pen","size":2,"pts":"qwJ8WhggBh4wBhIMBhYzBipTBjBHBi4zBg"}]}}]},{"type":"text","text":" Consider the following statements about the Preamble:"}]},{"type":"orderedList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"It was amended by the "},{"type":"text","text":"42nd Constitutional Amendment","marks":[{"type":"underline","attrs":{"color":"red"}}]},{"type":"text","text":" Act."}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"It "},{"type":"text","text":"is justiciable","marks":[{"type":"strike"}]},{"type":"text","text":", that is, it can be enforced in a court."}]}]}]},{"type":"paragraph","content":[{"type":"text","text":"Which of the statements given above is/are correct?"},{"type":"hardBreak"},{"type":"text","text":"(a) 1 only","marks":[{"type":"ring","attrs":{"color":"red"}}]},{"type":"hardBreak"},{"type":"text","text":"(b) 2 only"},{"type":"hardBreak"},{"type":"text","text":"(c) Both 1 and 2"},{"type":"hardBreak"},{"type":"text","text":"(d) Neither 1 nor 2"}]},{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Answer: (a)"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"In the Berubari Union case (1960) the Court held that the Preamble was "},{"type":"text","text":"not a part of the Constitution","marks":[{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":". Kesavananda Bharati (1973) set this right. It is still not enforceable in a court."}]}]}]}]},{"type":"paragraph","content":[{"type":"text","text":"Q2.","marks":[{"type":"bold"}]},{"type":"text","text":" A "},{"type":"text","text":"Money Bill","marks":[{"type":"underline","attrs":{"color":"blue"}}]},{"type":"text","text":" can be introduced only in:"},{"type":"hardBreak"},{"type":"text","text":"(a) the Rajya Sabha"},{"type":"hardBreak"},{"type":"text","text":"(b) the Lok Sabha","marks":[{"type":"ink","attrs":{"id":"t21.5","color":"green","strokes":[{"tool":"pen","size":2,"pts":"qwJ8WhggBh4wBhIMBhYzBipTBjBHBi4zBg"}]}}]},{"type":"hardBreak"},{"type":"text","text":"(c) either House"},{"type":"hardBreak"},{"type":"text","text":"(d) a joint sitting"}]},{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Answer: (b)"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"The Rajya Sabha must return a Money Bill within "},{"type":"text","text":"fourteen days","marks":[{"type":"ring","attrs":{"color":"blue"}}]},{"type":"text","text":". It may suggest changes, which the Lok Sabha is free to accept or reject."}]}]}]}]},{"type":"paragraph","content":[{"type":"text","text":"Q3.","marks":[{"type":"bold"}]},{"type":"text","text":" Which Article gives the right to constitutional remedies?"},{"type":"hardBreak"},{"type":"text","text":"(a) Article 14"},{"type":"hardBreak"},{"type":"text","text":"(b) Article 19"},{"type":"hardBreak"},{"type":"text","text":"(c) Article 32"},{"type":"hardBreak"},{"type":"text","text":"(d) Article 226"}]}]}', 'Q1. Consider the following statements about the Preamble:
It was amended by the 42nd Constitutional Amendment Act.
It is justiciable, that is, it can be enforced in a court.
Which of the statements given above is/are correct?
(a) 1 only
(b) 2 only
(c) Both 1 and 2
(d) Neither 1 nor 2
Answer: (a)
In the Berubari Union case (1960) the Court held that the Preamble was not a part of the Constitution. Kesavananda Bharati (1973) set this right. It is still not enforceable in a court.
Q2. A Money Bill can be introduced only in:
(a) the Rajya Sabha
(b) the Lok Sabha
(c) either House
(d) a joint sitting
Answer: (b)
The Rajya Sabha must return a Money Bill within fourteen days. It may suggest changes, which the Lok Sabha is free to accept or reject.
Q3. Which Article gives the right to constitutional remedies?
(a) Article 14
(b) Article 19
(c) Article 32
(d) Article 226', ' drawing table hl:yellow ', NULL, 'note', NULL, '{}', 1798516800000, 1797739200000, 1798516800000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('4c1fa510-f85c-4913-8e19-33f5f83f6b1e', 'e7e927dc-30d3-4acc-91e9-b006cd4df9ac', 'Fundamental Rights: Articles 12 to 35', '{"type":"doc","content":[{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Right"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Articles"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Hook to remember"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Equality"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"14 to 18"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Law, no discrimination, jobs, untouchability, titles"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Freedom"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"19 to 22"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Six freedoms, crimes, life, arrest"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Against exploitation"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"23 and 24"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Forced labour, child labour"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Freedom of religion"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"25 to 28"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Conscience, managing affairs, taxes, teaching"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Culture and education"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"29 and 30"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Minorities"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Constitutional remedies"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"32"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"\"Heart and soul\" (Dr Ambedkar)"}]}]}]}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Right to property","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":" left this list by the 44th Amendment (1978) and is now Article 300A"}]}]}]}]}', 'Right
Articles
Hook to remember
Equality
14 to 18
Law, no discrimination, jobs, untouchability, titles
Freedom
19 to 22
Six freedoms, crimes, life, arrest
Against exploitation
23 and 24
Forced labour, child labour
Freedom of religion
25 to 28
Conscience, managing affairs, taxes, teaching
Culture and education
29 and 30
Minorities
Constitutional remedies
32
"Heart and soul" (Dr Ambedkar)
Right to property left this list by the 44th Amendment (1978) and is now Article 300A', ' table hl:yellow ', NULL, 'note', NULL, '{}', NULL, 1797728400000, 1798506000000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('97f5c9bb-8aee-4bdf-b16f-7a3a4c1a7c37', 'c87c4bca-0f89-45c1-afa1-9597a4bc0bc1', 'Southwest monsoon', '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Onset"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Reaches Kerala around "},{"type":"text","text":"1 June","marks":[{"type":"highlight","attrs":{"color":"yellow"}}]}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Two arms: the "},{"type":"text","text":"Arabian Sea arm","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":" and the "},{"type":"text","text":"Bay of Bengal arm","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]}]}]}]},{"type":"paragraph","content":[{"type":"picture","attrs":{"id":"8e13ba9f515f152e62417ca163415990","width":78,"caption":"Two arms of the monsoon"}}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Withdrawal"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Begins from northwest Rajasthan in the second half of September"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"The "},{"type":"text","text":"retreating monsoon","marks":[{"type":"italic"}]},{"type":"text","text":" brings rain to the Tamil Nadu coast"}]}]}]}]}', 'Onset
Reaches Kerala around 1 June
Two arms: the Arabian Sea arm and the Bay of Bengal arm
Two arms of the monsoon
Withdrawal
Begins from northwest Rajasthan in the second half of September
The retreating monsoon brings rain to the Tamil Nadu coast', ' hl:yellow picture ', '8e13ba9f515f152e62417ca163415990', 'note', NULL, '{}', NULL, 1797652800000, 1798430400000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('b9e39674-729a-4ff5-bce3-5e6e59496f2b', 'e3047900-737c-45e4-ae3f-066bbd7bb188', 'Nephron and urine formation', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"The working unit of the kidney. Each kidney has about a million."}]},{"type":"paragraph","content":[{"type":"picture","attrs":{"id":"347281eb945ffacf322e170ed93b64c6","width":70,"caption":""}}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Three steps"}]},{"type":"orderedList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Filtration","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": in the glomerulus, under pressure"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Reabsorption","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": glucose and most water go back, mainly in the proximal tubule"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Secretion","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": extra ions and wastes are added"}]}]}]},{"type":"paragraph","content":[{"type":"text","text":"Water balance: H"},{"type":"text","text":"2","marks":[{"type":"subscript"}]},{"type":"text","text":"O is taken back in the collecting duct when "},{"type":"text","text":"ADH","marks":[{"type":"highlight","attrs":{"color":"blue"}}]},{"type":"text","text":" is present."}]}]}', 'The working unit of the kidney. Each kidney has about a million.
Three steps
Filtration: in the glomerulus, under pressure
Reabsorption: glucose and most water go back, mainly in the proximal tubule
Secretion: extra ions and wastes are added
Water balance: H2O is taken back in the collecting duct when ADH is present.', ' picture hl:yellow hl:blue ', '347281eb945ffacf322e170ed93b64c6', 'note', NULL, '{}', 1798416000000, 1797638400000, 1798416000000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('bbaf5ceb-eb76-4d88-87ad-5ec63f37d985', 'acc0c785-0b3a-4a11-a9a4-1368c8ce3a72', 'Repo rate, CRR and SLR', '{"type":"doc","content":[{"type":"table","content":[{"type":"tableRow","content":[{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"Tool"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"What it is"}]}]},{"type":"tableHeader","content":[{"type":"paragraph","content":[{"type":"text","text":"When it goes up"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Repo rate"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"RBI lends to banks for a short time against securities"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Loans cost more"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"CRR"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Part of deposits kept with the RBI in cash; earns no interest"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Banks can lend less"}]}]}]},{"type":"tableRow","content":[{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"SLR"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Part of deposits kept in cash, gold or approved securities"}]}]},{"type":"tableCell","content":[{"type":"paragraph","content":[{"type":"text","text":"Banks can lend less"}]}]}]}]}]}', 'Tool
What it is
When it goes up
Repo rate
RBI lends to banks for a short time against securities
Loans cost more
CRR
Part of deposits kept with the RBI in cash; earns no interest
Banks can lend less
SLR
Part of deposits kept in cash, gold or approved securities
Banks can lend less', ' table ', NULL, 'note', NULL, '{}', NULL, 1797573600000, 1798351200000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('164622f0-84ac-4940-8613-dfaafc5c58c6', '0bc16f8f-97c2-4e8f-bc28-677cee438920', 'Integrity and probity', '{"type":"doc","content":[{"type":"blockquote","content":[{"type":"paragraph","content":[{"type":"text","text":"Integrity: doing the right thing when no one is watching."}]}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Probity","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": tested and proven honesty in public life"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Integrity","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": values and actions are one"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Objectivity","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": deciding on merit and evidence"}]}]}]},{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Case-study frame"}]},{"type":"orderedList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Who is affected?"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"What values are in conflict?"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Options, with the cost of each"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Decision, and how it will be explained"}]}]}]}]}', 'Integrity: doing the right thing when no one is watching.
Probity: tested and proven honesty in public life
Integrity: values and actions are one
Objectivity: deciding on merit and evidence
Case-study frame
Who is affected?
What values are in conflict?
Options, with the cost of each
Decision, and how it will be explained', ' hl:yellow ', NULL, 'note', NULL, '{}', NULL, 1797487200000, 1798264800000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('e0b03c54-f675-4dd3-9ec0-fb0c90eea6cd', 'e7e927dc-30d3-4acc-91e9-b006cd4df9ac', 'संघ की कार्यपालिका', '{"type":"doc","content":[{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"मुख्य बातें"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"अनुच्छेद 52","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": भारत का एक राष्ट्रपति होगा"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"अनुच्छेद 53","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": संघ की कार्यपालिका शक्ति राष्ट्रपति में निहित होगी"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"अनुच्छेद 74","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": राष्ट्रपति को सलाह देने के लिए मंत्रिपरिषद"}]}]}]}]}', 'मुख्य बातें
अनुच्छेद 52: भारत का एक राष्ट्रपति होगा
अनुच्छेद 53: संघ की कार्यपालिका शक्ति राष्ट्रपति में निहित होगी
अनुच्छेद 74: राष्ट्रपति को सलाह देने के लिए मंत्रिपरिषद', ' hl:yellow ', NULL, 'note', NULL, '{}', NULL, 1797400800000, 1798178400000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('bcc69d6b-dee5-4363-b2ee-cc5f27d748e7', '1b06e563-d31b-49a5-9baf-888e1d131f61', 'Essay openings that work', '{"type":"doc","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Start from one person''s day, then widen to the country"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Start from a question the reader cannot answer at once"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Never start from a dictionary meaning"}]}]}]}]}', 'Start from one person''s day, then widen to the country
Start from a question the reader cannot answer at once
Never start from a dictionary meaning', '  ', NULL, 'note', NULL, '{}', NULL, 1797228000000, 1798005600000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('8049fba2-0de2-46c7-863c-23695d94ef79', 'inbox', '', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Ask in the library about the newspaper archive"}]},{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"timings"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"can I take photos of a page?"}]}]}]}]}', 'Ask in the library about the newspaper archive
timings
can I take photos of a page?', '  ', NULL, 'note', NULL, '{}', NULL, 1797141600000, 1797919200000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('1f164535-b125-4060-990c-cea46b59a8d7', 'c87c4bca-0f89-45c1-afa1-9597a4bc0bc1', 'Rocks and minerals', '{"type":"doc","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Igneous","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": cooled from magma or lava (granite, basalt)"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Sedimentary","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": laid down in layers (sandstone, limestone)"}]}]},{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"Metamorphic","marks":[{"type":"bold"},{"type":"highlight","attrs":{"color":"yellow"}}]},{"type":"text","text":": changed by heat and pressure (marble, slate)"}]}]}]}]}', 'Igneous: cooled from magma or lava (granite, basalt)
Sedimentary: laid down in layers (sandstone, limestone)
Metamorphic: changed by heat and pressure (marble, slate)', ' hl:yellow ', NULL, 'note', NULL, '{}', NULL, 1796968800000, 1797746400000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('ad5dafed-2314-4383-89c8-fe133b5fb6de', 'inbox', 'The Finance Commission', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Article 280 sets up a Finance Commission every five years."}]}]}', 'Article 280 sets up a Finance Commission every five years.', '  ', NULL, 'clip', 'https://example.org/finance', '{}', NULL, 1798524000000, 1798524000000, NULL, 1);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('918c03c5-098e-4e85-a327-ababcdb4c781', 'inbox', 'हिंदी का पाठ', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"अनुच्छेद 280: वित्त आयोग। हर पाँच साल में।"}]}]}', 'अनुच्छेद 280: वित्त आयोग। हर पाँच साल में।', '  ', NULL, 'note', NULL, '{}', 1798524000000, 1798524000000, 1798527600000, NULL, 2);
INSERT INTO notes (id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev) VALUES ('b9aca069-a056-483f-8e35-e5406d62f682', 'inbox', 'An old list', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Put in the trash."}]}]}', 'Put in the trash.', '  ', NULL, 'note', NULL, '{}', NULL, 1798527600000, 1798527600000, 1798527600000, 1);
INSERT INTO tags (path, position) VALUES ('economy/money', 0);
INSERT INTO tags (path, position) VALUES ('essay', 0);
INSERT INTO tags (path, position) VALUES ('ethics', 0);
INSERT INTO tags (path, position) VALUES ('geography', 0);
INSERT INTO tags (path, position) VALUES ('geography/climate', 0);
INSERT INTO tags (path, position) VALUES ('polity', 0);
INSERT INTO tags (path, position) VALUES ('polity/constitution', 0);
INSERT INTO tags (path, position) VALUES ('practice', 0);
INSERT INTO tags (path, position) VALUES ('revise', 0);
INSERT INTO tags (path, position) VALUES ('science/biology', 0);
INSERT INTO tags (path, position) VALUES ('हिंदी', 0);
INSERT INTO note_tags (noteId, tag) VALUES ('164622f0-84ac-4940-8613-dfaafc5c58c6', 'ethics');
INSERT INTO note_tags (noteId, tag) VALUES ('1f164535-b125-4060-990c-cea46b59a8d7', 'geography');
INSERT INTO note_tags (noteId, tag) VALUES ('4c1fa510-f85c-4913-8e19-33f5f83f6b1e', 'polity/constitution');
INSERT INTO note_tags (noteId, tag) VALUES ('4c1fa510-f85c-4913-8e19-33f5f83f6b1e', 'revise');
INSERT INTO note_tags (noteId, tag) VALUES ('74f008dd-2168-4753-91cc-0a68bd5f2a23', 'polity');
INSERT INTO note_tags (noteId, tag) VALUES ('74f008dd-2168-4753-91cc-0a68bd5f2a23', 'practice');
INSERT INTO note_tags (noteId, tag) VALUES ('97f5c9bb-8aee-4bdf-b16f-7a3a4c1a7c37', 'geography/climate');
INSERT INTO note_tags (noteId, tag) VALUES ('a22e19e4-74dc-4001-a989-466fc6516e5b', 'polity/constitution');
INSERT INTO note_tags (noteId, tag) VALUES ('a22e19e4-74dc-4001-a989-466fc6516e5b', 'revise');
INSERT INTO note_tags (noteId, tag) VALUES ('b9e39674-729a-4ff5-bce3-5e6e59496f2b', 'science/biology');
INSERT INTO note_tags (noteId, tag) VALUES ('bbaf5ceb-eb76-4d88-87ad-5ec63f37d985', 'economy/money');
INSERT INTO note_tags (noteId, tag) VALUES ('bbaf5ceb-eb76-4d88-87ad-5ec63f37d985', 'revise');
INSERT INTO note_tags (noteId, tag) VALUES ('bcc69d6b-dee5-4363-b2ee-cc5f27d748e7', 'essay');
INSERT INTO note_tags (noteId, tag) VALUES ('e0b03c54-f675-4dd3-9ec0-fb0c90eea6cd', 'polity');
INSERT INTO note_tags (noteId, tag) VALUES ('e0b03c54-f675-4dd3-9ec0-fb0c90eea6cd', 'हिंदी');
INSERT INTO tasks (id, noteId, text, dueOn, doneAt, position, createdAt, updatedAt, deletedAt) VALUES ('9ccea23d-0f75-4f0a-aa9f-65a56f56c735', NULL, 'Revise the Fundamental Rights table', '2026-12-29', NULL, 1, 1798524000000, 1798524000000, NULL);
INSERT INTO tasks (id, noteId, text, dueOn, doneAt, position, createdAt, updatedAt, deletedAt) VALUES ('f88bbc11-0667-46dc-9d96-ff2ac3bc6894', NULL, 'Practice set 5, timed', '2026-12-30', NULL, 2, 1798524000000, 1798524000000, NULL);
INSERT INTO tasks (id, noteId, text, dueOn, doneAt, position, createdAt, updatedAt, deletedAt) VALUES ('803a2e48-e0e8-499d-8f68-9937b40fa620', NULL, 'Redraw the monsoon map from memory', NULL, NULL, 3, 1798524000000, 1798524000000, NULL);
INSERT INTO tasks (id, noteId, text, dueOn, doneAt, position, createdAt, updatedAt, deletedAt) VALUES ('a1f48714-5401-4e8f-88ca-68b7ffd511f3', NULL, 'Read two editorials', '2026-12-29', 1798524000000, 4, 1798524000000, 1798524000000, NULL);
INSERT INTO tasks (id, noteId, text, dueOn, doneAt, position, createdAt, updatedAt, deletedAt) VALUES ('1db5b88e-606c-4e1d-bada-f9fbc09cff0f', 'ad5dafed-2314-4383-89c8-fe133b5fb6de', 'Revise Article 280', '2027-01-04', NULL, 5, 1798524000000, 1798524000000, NULL);
INSERT INTO comments (id, noteId, quote, text, createdAt, doneAt) VALUES ('cf19a32b-e648-4417-8e40-2dec68553b81', 'ad5dafed-2314-4383-89c8-fe133b5fb6de', 'Article 280', 'Also the State Finance Commissions.', 1798524000000, NULL);
INSERT INTO searches (id, name, query, position, deletedAt) VALUES ('0da19248-b9ae-49b3-92a5-390e75d320df', 'Polity this week', 'tag:polity updated:week', 1, NULL);
INSERT INTO files (id, kind, name, mime, size, width, height, seconds, words, data, createdAt, readAt, tries, fixedAt) VALUES ('347281eb945ffacf322e170ed93b64c6', 'picture', 'Nephron', 'image/svg+xml', 1035, 1200, 640, NULL, '', NULL, 1798524000000, NULL, 0, NULL);
INSERT INTO files (id, kind, name, mime, size, width, height, seconds, words, data, createdAt, readAt, tries, fixedAt) VALUES ('8e13ba9f515f152e62417ca163415990', 'picture', 'Monsoon', 'image/svg+xml', 830, 1200, 620, NULL, '', NULL, 1798524000000, NULL, 0, NULL);
INSERT INTO files (id, kind, name, mime, size, width, height, seconds, words, data, createdAt, readAt, tries, fixedAt) VALUES ('76737f3f2e3340e1e954401d7757f118', 'document', 'Syllabus.pdf', 'application/pdf', 16, NULL, NULL, NULL, '', NULL, 1798524000000, NULL, 0, NULL);
INSERT INTO note_files (noteId, fileId) VALUES ('b9e39674-729a-4ff5-bce3-5e6e59496f2b', '347281eb945ffacf322e170ed93b64c6');
INSERT INTO note_files (noteId, fileId) VALUES ('97f5c9bb-8aee-4bdf-b16f-7a3a4c1a7c37', '8e13ba9f515f152e62417ca163415990');
INSERT INTO versions (noteId, at, title, doc, why) VALUES ('918c03c5-098e-4e85-a327-ababcdb4c781', 1798524000000, 'हिंदी का पाठ', X'6dc9210ec2401005d0ab6c46573428b257692a366503aadd342320cd0a0420089a04ec9f0687aaee55fe51484a70a827de207a4851bc6cba460a69ba5663abe2abe11729f461db87b4fbdf1af72ac5172fc48978d18ec48376239eb40b31bad5baf48e988899c05270c49978d3aec49d06c975aef307', 'edit');
INSERT INTO settings (key, value) VALUES ('scratchPad', '"Kesavananda Bharati: 24 April 1973, 13 judges, decided 7 to 6"');
INSERT INTO outbox (kind, id, at) VALUES ('note', '164622f0-84ac-4940-8613-dfaafc5c58c6', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', '1f164535-b125-4060-990c-cea46b59a8d7', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', '4c1fa510-f85c-4913-8e19-33f5f83f6b1e', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', '74f008dd-2168-4753-91cc-0a68bd5f2a23', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', '8049fba2-0de2-46c7-863c-23695d94ef79', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', '918c03c5-098e-4e85-a327-ababcdb4c781', 1798527600000);
INSERT INTO outbox (kind, id, at) VALUES ('note', '97f5c9bb-8aee-4bdf-b16f-7a3a4c1a7c37', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', 'a22e19e4-74dc-4001-a989-466fc6516e5b', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', 'ad5dafed-2314-4383-89c8-fe133b5fb6de', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', 'b9aca069-a056-483f-8e35-e5406d62f682', 1798527600000);
INSERT INTO outbox (kind, id, at) VALUES ('note', 'b9e39674-729a-4ff5-bce3-5e6e59496f2b', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', 'bbaf5ceb-eb76-4d88-87ad-5ec63f37d985', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', 'bcc69d6b-dee5-4363-b2ee-cc5f27d748e7', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('note', 'e0b03c54-f675-4dd3-9ec0-fb0c90eea6cd', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('places', '', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('settings', '', 1798524000000);
INSERT INTO outbox (kind, id, at) VALUES ('tasks', '', 1798524000000);
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (1, 'a22e19e4-74dc-4001-a989-466fc6516e5b', 'The Preamble', 'Why it matters
Source of authority: the people of India, not a king and not the British Parliament
Nature of the State: Sovereign, Socialist, Secular, Democratic, Republic
Aims: Justice, Liberty, Equality, Fraternity
Date of adoption: 26 November 1949
Remember
It was changed only once, by the 42nd Amendment (1976), which added Socialist, Secular and Integrity.
Is it a part of the Constitution?
Case
Year
What the Supreme Court said
Berubari Union
1960
Not a part of the Constitution
Kesavananda Bharati
1973
A part of it; can be amended, but not its basic structure
LIC of India
1995
An integral part of the Constitution
Words that are asked again and again
Sovereign: no outside power over India
Republic: the head of State is elected, not born to the post
Fraternity: the only word tied to the dignity of the individual
Learn the order of the five words
Write the Preamble once without looking', 'polity/constitution revise
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (2, '74f008dd-2168-4753-91cc-0a68bd5f2a23', 'Practice set 4: Polity', 'Q1. Consider the following statements about the Preamble:
It was amended by the 42nd Constitutional Amendment Act.
It is justiciable, that is, it can be enforced in a court.
Which of the statements given above is/are correct?
(a) 1 only
(b) 2 only
(c) Both 1 and 2
(d) Neither 1 nor 2
Answer: (a)
In the Berubari Union case (1960) the Court held that the Preamble was not a part of the Constitution. Kesavananda Bharati (1973) set this right. It is still not enforceable in a court.
Q2. A Money Bill can be introduced only in:
(a) the Rajya Sabha
(b) the Lok Sabha
(c) either House
(d) a joint sitting
Answer: (b)
The Rajya Sabha must return a Money Bill within fourteen days. It may suggest changes, which the Lok Sabha is free to accept or reject.
Q3. Which Article gives the right to constitutional remedies?
(a) Article 14
(b) Article 19
(c) Article 32
(d) Article 226', 'polity practice
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (3, '4c1fa510-f85c-4913-8e19-33f5f83f6b1e', 'Fundamental Rights: Articles 12 to 35', 'Right
Articles
Hook to remember
Equality
14 to 18
Law, no discrimination, jobs, untouchability, titles
Freedom
19 to 22
Six freedoms, crimes, life, arrest
Against exploitation
23 and 24
Forced labour, child labour
Freedom of religion
25 to 28
Conscience, managing affairs, taxes, teaching
Culture and education
29 and 30
Minorities
Constitutional remedies
32
"Heart and soul" (Dr Ambedkar)
Right to property left this list by the 44th Amendment (1978) and is now Article 300A', 'polity/constitution revise
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (4, '97f5c9bb-8aee-4bdf-b16f-7a3a4c1a7c37', 'Southwest monsoon', 'Onset
Reaches Kerala around 1 June
Two arms: the Arabian Sea arm and the Bay of Bengal arm
Two arms of the monsoon
Withdrawal
Begins from northwest Rajasthan in the second half of September
The retreating monsoon brings rain to the Tamil Nadu coast', 'geography/climate
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (5, 'b9e39674-729a-4ff5-bce3-5e6e59496f2b', 'Nephron and urine formation', 'The working unit of the kidney. Each kidney has about a million.
Three steps
Filtration: in the glomerulus, under pressure
Reabsorption: glucose and most water go back, mainly in the proximal tubule
Secretion: extra ions and wastes are added
Water balance: H2O is taken back in the collecting duct when ADH is present.', 'science/biology
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (6, 'bbaf5ceb-eb76-4d88-87ad-5ec63f37d985', 'Repo rate, CRR and SLR', 'Tool
What it is
When it goes up
Repo rate
RBI lends to banks for a short time against securities
Loans cost more
CRR
Part of deposits kept with the RBI in cash; earns no interest
Banks can lend less
SLR
Part of deposits kept in cash, gold or approved securities
Banks can lend less', 'economy/money revise
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (7, '164622f0-84ac-4940-8613-dfaafc5c58c6', 'Integrity and probity', 'Integrity: doing the right thing when no one is watching.
Probity: tested and proven honesty in public life
Integrity: values and actions are one
Objectivity: deciding on merit and evidence
Case-study frame
Who is affected?
What values are in conflict?
Options, with the cost of each
Decision, and how it will be explained', 'ethics
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (8, 'e0b03c54-f675-4dd3-9ec0-fb0c90eea6cd', 'संघ की कार्यपालिका', 'मुख्य बातें
अनुच्छेद 52: भारत का एक राष्ट्रपति होगा
अनुच्छेद 53: संघ की कार्यपालिका शक्ति राष्ट्रपति में निहित होगी
अनुच्छेद 74: राष्ट्रपति को सलाह देने के लिए मंत्रिपरिषद', 'polity हिंदी
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (9, 'bcc69d6b-dee5-4363-b2ee-cc5f27d748e7', 'Essay openings that work', 'Start from one person''s day, then widen to the country
Start from a question the reader cannot answer at once
Never start from a dictionary meaning', 'essay
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (10, '8049fba2-0de2-46c7-863c-23695d94ef79', '', 'Ask in the library about the newspaper archive
timings
can I take photos of a page?', '
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (11, '1f164535-b125-4060-990c-cea46b59a8d7', 'Rocks and minerals', 'Igneous: cooled from magma or lava (granite, basalt)
Sedimentary: laid down in layers (sandstone, limestone)
Metamorphic: changed by heat and pressure (marble, slate)', 'geography
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (12, 'ad5dafed-2314-4383-89c8-fe133b5fb6de', 'The Finance Commission', 'Article 280 sets up a Finance Commission every five years.', '
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (13, '918c03c5-098e-4e85-a327-ababcdb4c781', 'हिंदी का पाठ', 'अनुच्छेद 280: वित्त आयोग। हर पाँच साल में।', '
');
INSERT INTO find (rowid, noteId, title, body, extra) VALUES (14, 'b9aca069-a056-483f-8e35-e5406d62f682', 'An old list', 'Put in the trash.', '
');
CREATE INDEX notes_by_notebook ON notes(notebookId, trashedAt, updatedAt DESC);
CREATE INDEX notes_by_time ON notes(trashedAt, updatedAt DESC);
CREATE INDEX tags_of_note ON note_tags(noteId);
CREATE INDEX links_back ON links(toId);
CREATE INDEX notes_of_file ON note_files(fileId);
CREATE INDEX notes_at_a_glance ON notes(id, trashedAt, updatedAt, pinnedAt, createdAt, notebookId);
CREATE INDEX files_to_read ON files(createdAt) WHERE readAt IS NULL;
CREATE INDEX ai_changes_by_time ON ai_changes(at);
CREATE INDEX ai_changes_by_app ON ai_changes(app, at);
CREATE INDEX ai_changes_by_signin ON ai_changes(signin, at);
CREATE INDEX notes_pinned ON notes(trashedAt, updatedAt DESC, pinnedAt, id) WHERE pinnedAt IS NOT NULL;
CREATE INDEX notes_clipped ON notes(trashedAt, updatedAt DESC, pinnedAt, id) WHERE kind = 'clip';
PRAGMA user_version = 9;
