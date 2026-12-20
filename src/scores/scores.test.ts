// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { LEVEL_IDS } from '../game';
import {
  MAX_SCORES,
  LEGACY_SCORES_KEY,
  SCORES_KEY,
  addScore,
  cleanName,
  compareScores,
  entersTopToday,
  formatPoints,
  formatRow,
  isValidName,
  loadScores,
  localDay,
  newIds,
  parseScore,
  placeToday,
  removeScore,
  saveScores,
  topAllTime,
  topToday,
  trimScores,
  type KeyValueStorage,
  type Score,
} from '.';

const TODAY = '2026-12-19';

function make(over: Partial<Score> = {}): Score {
  return {
    id: 'a1',
    mode: 'duo',
    level: 'normal',
    player: 'LUCA',
    coach: 'MARA',
    score: 3850,
    cores: 3,
    secondsLeft: 17,
    hits: 1,
    day: TODAY,
    at: 1000,
    ...over,
  };
}

function fakeStorage(initial?: string): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SCORES_KEY, initial);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('parseScore', () => {
  it('accepts a valid duo and solo entry', () => {
    expect(parseScore(make())).toEqual(make());
    const solo = make({ mode: 'solo', coach: '' });
    expect(parseScore(solo)).toEqual(solo);
  });

  it('accepts the skip marker as a name', () => {
    expect(parseScore(make({ player: '???', coach: '???' }))).not.toBeNull();
  });

  it('rejects missing fields', () => {
    for (const key of Object.keys(make())) {
      const copy: Record<string, unknown> = { ...make() };
      delete copy[key];
      expect(parseScore(copy), key).toBeNull();
    }
  });

  it('rejects wrong types', () => {
    expect(parseScore(null)).toBeNull();
    expect(parseScore([])).toBeNull();
    expect(parseScore('x')).toBeNull();
    expect(parseScore(make({ score: '10' as unknown as number }))).toBeNull();
    expect(parseScore(make({ hits: 1.5 }))).toBeNull();
    expect(parseScore(make({ score: -1 }))).toBeNull();
    expect(parseScore(make({ at: Number.NaN }))).toBeNull();
    expect(parseScore(make({ id: 5 as unknown as string }))).toBeNull();
    expect(parseScore(make({ mode: 'trio' as never }))).toBeNull();
    expect(parseScore(make({ level: 'impossible' as never }))).toBeNull();
  });

  it('accepts the four levels', () => {
    for (const level of LEVEL_IDS) expect(parseScore(make({ level }))).toEqual(make({ level }));
  });

  it('bounds the seconds left and the hits by level', () => {
    expect(parseScore(make({ level: 'easy', secondsLeft: 80 }))).not.toBeNull();
    expect(parseScore(make({ level: 'normal', secondsLeft: 80 }))).toBeNull();
    expect(parseScore(make({ level: 'death', hits: 1 }))).not.toBeNull();
    expect(parseScore(make({ level: 'death', hits: 2 }))).toBeNull();
  });

  it('rejects out-of-range numbers and bad days', () => {
    expect(parseScore(make({ cores: 7 }))).toBeNull();
    expect(parseScore(make({ secondsLeft: 76 }))).toBeNull();
    expect(parseScore(make({ day: '2026-13-01' }))).toBeNull();
    expect(parseScore(make({ day: '19/12/2026' }))).toBeNull();
  });

  it('accepts only real calendar days', () => {
    for (const day of ['2026-02-30', '2026-02-29', '2026-04-31', '1900-02-29']) {
      expect(parseScore(make({ day })), day).toBeNull();
    }
    for (const day of ['2024-02-29', '2000-02-29', '2026-12-31']) {
      expect(parseScore(make({ day })), day).not.toBeNull();
    }
  });

  it('rejects names that are too long, empty or with forbidden characters', () => {
    expect(parseScore(make({ player: 'ABCDEFGHIJK' }))).toBeNull();
    expect(parseScore(make({ player: '' }))).toBeNull();
    expect(parseScore(make({ player: 'luca' }))).toBeNull();
    expect(parseScore(make({ player: 'LU<CA>' }))).toBeNull();
    expect(parseScore(make({ coach: 'MA!RA' }))).toBeNull();
    expect(parseScore(make({ coach: '' }))).toBeNull();
  });

  it('wants an empty coach in solo mode', () => {
    expect(parseScore(make({ mode: 'solo', coach: 'MARA' }))).toBeNull();
  });
});

describe('names', () => {
  it('cleans typed text', () => {
    expect(cleanName('luca')).toBe('LUCA');
    expect(cleanName('a.b,c!')).toBe('ABC');
    expect(cleanName('abcdefghijklmnop')).toBe('ABCDEFGHIJ');
    expect(cleanName('  x  ')).toBe('X');
    expect(cleanName('')).toBe('???');
    expect(cleanName('!!!')).toBe('???');
    expect(cleanName('   ')).toBe('???');
    expect(cleanName('ana-maria 2')).toBe('ANA-MARIA');
  });

  it('validates names', () => {
    expect(isValidName('A-B 1')).toBe(true);
    expect(isValidName('???')).toBe(true);
    expect(isValidName('??')).toBe(false);
    expect(isValidName(3)).toBe(false);
  });
});

describe('loadScores and saveScores', () => {
  it('reads valid entries and drops the others', () => {
    const storage = fakeStorage(JSON.stringify([make(), { id: 'bad' }, 7, make({ id: 'a2' })]));
    expect(loadScores(storage).map((s) => s.id)).toEqual(['a1', 'a2']);
  });

  it('drops duplicate ids', () => {
    expect(loadScores(fakeStorage(JSON.stringify([make(), make()])))).toHaveLength(1);
  });

  it('treats broken JSON, non-arrays, no storage and a throwing storage as empty', () => {
    expect(loadScores(fakeStorage('{oops'))).toEqual([]);
    expect(loadScores(fakeStorage('{"a":1}'))).toEqual([]);
    expect(loadScores(fakeStorage())).toEqual([]);
    expect(loadScores(null)).toEqual([]);
    const throwing: KeyValueStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {},
    };
    expect(loadScores(throwing)).toEqual([]);
  });

  it('keeps going when storage is missing or full', () => {
    expect(addScore(null, make())).toBeNull();
    const full: KeyValueStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(saveScores(full, [make()])).toBe(false);
    expect(addScore(full, make())).toBeNull();
  });

  it('adds and removes entries', () => {
    const storage = fakeStorage();
    addScore(storage, make());
    addScore(storage, make({ id: 'a2', score: 1000 }));
    expect(loadScores(storage).map((s) => s.id)).toEqual(['a1', 'a2']);
    expect(removeScore(storage, 'a1')?.map((s) => s.id)).toEqual(['a2']);
    expect(loadScores(storage).map((s) => s.id)).toEqual(['a2']);
  });

  it('keeps at most 500 entries, dropping the lowest', () => {
    const storage = fakeStorage();
    const many = Array.from({ length: 520 }, (_, i) => make({ id: `s${i}`, score: i * 10, at: i }));
    expect(saveScores(storage, many)).toBe(true);
    const stored = loadScores(storage);
    expect(stored).toHaveLength(MAX_SCORES);
    expect(Math.min(...stored.map((s) => s.score))).toBe(200);
    addScore(storage, make({ id: 'low', score: 5 }));
    expect(loadScores(storage).some((s) => s.id === 'low')).toBe(false);
    addScore(storage, make({ id: 'high', score: 99999 }));
    expect(loadScores(storage)[0]?.id).toBe('high');
    expect(loadScores(storage)).toHaveLength(MAX_SCORES);
  });
});

describe('trimScores with a full archive', () => {
  it('keeps the first score of the latest day', () => {
    const storage = fakeStorage();
    const old = Array.from({ length: 500 }, (_, i) =>
      make({ id: `y${i}`, score: 5000 + i, day: '2026-12-18', at: i + 1 }),
    );
    expect(saveScores(storage, old)).toBe(true);
    const result = addScore(storage, make({ id: 'today', score: 10, day: TODAY, at: 100000 }));
    expect(result).toHaveLength(MAX_SCORES);
    const ids = loadScores(storage).map((s) => s.id);
    expect(ids).toContain('today');
    expect(ids).not.toContain('y0');
  });

  it('protects the top 10 of every level', () => {
    const normal = Array.from({ length: 500 }, (_, i) =>
      make({ id: `n${i}`, score: 5000 + i, day: '2026-12-18', at: i + 1 }),
    );
    const death = Array.from({ length: 10 }, (_, i) =>
      make({ id: `d${i}`, level: 'death', score: 1 + i, day: '2026-12-01', at: 1 + i }),
    );
    const trimmed = trimScores([...normal, ...death]);
    expect(trimmed).toHaveLength(MAX_SCORES);
    const ids = trimmed.map((s) => s.id);
    for (const s of death) expect(ids).toContain(s.id);
    expect(ids).toContain('n499');
  });
});

describe('rankings', () => {
  const list = [
    make({ id: 'low', score: 1000 }),
    make({ id: 'high', score: 3000 }),
    make({ id: 'old', score: 2000, at: 1, day: '2026-12-01' }),
    make({ id: 'tieMoreTime', score: 2000, secondsLeft: 30, at: 50 }),
    make({ id: 'tieOlder', score: 2000, secondsLeft: 10, at: 10 }),
    make({ id: 'tieNewer', score: 2000, secondsLeft: 10, at: 20 }),
    make({ id: 'solo', mode: 'solo', coach: '', score: 9999 }),
  ];

  it('orders by score, then seconds left, then age', () => {
    const ids = topAllTime(list, 'duo', 'normal').map((s) => s.id);
    expect(ids).toEqual(['high', 'tieMoreTime', 'old', 'tieOlder', 'tieNewer', 'low']);
    expect(compareScores(make({ at: 1 }), make({ at: 2 }))).toBeLessThan(0);
  });

  it('separates today from all time', () => {
    expect(topToday(list, 'duo', 'normal', TODAY).map((s) => s.id)).not.toContain('old');
    expect(topAllTime(list, 'duo', 'normal').map((s) => s.id)).toContain('old');
  });

  it('separates modes and levels', () => {
    expect(topToday(list, 'solo', 'normal', TODAY).map((s) => s.id)).toEqual(['solo']);
    expect(topAllTime(list, 'duo', 'normal').map((s) => s.id)).not.toContain('solo');
  });

  it('keeps a top 10 for each level, today and all time', () => {
    const levels = [
      make({ id: 'n', score: 100 }),
      make({ id: 'e', level: 'easy', score: 200 }),
      make({ id: 'd', level: 'death', score: 300 }),
      make({ id: 'dOld', level: 'death', score: 400, day: '2026-12-01' }),
    ];
    expect(topToday(levels, 'duo', 'normal', TODAY).map((s) => s.id)).toEqual(['n']);
    expect(topToday(levels, 'duo', 'easy', TODAY).map((s) => s.id)).toEqual(['e']);
    expect(topToday(levels, 'duo', 'death', TODAY).map((s) => s.id)).toEqual(['d']);
    expect(topToday(levels, 'duo', 'hard', TODAY)).toEqual([]);
    expect(topAllTime(levels, 'duo', 'death').map((s) => s.id)).toEqual(['dOld', 'd']);
    expect(topAllTime(levels, 'duo', 'normal').map((s) => s.id)).toEqual(['n']);
  });

  it('limits the list to n', () => {
    expect(topAllTime(list, 'duo', 'normal', 2)).toHaveLength(2);
  });

  it('finds the place of a score today', () => {
    expect(placeToday(list, 'high', TODAY)).toBe(1);
    expect(placeToday(list, 'low', TODAY)).toBe(5);
    expect(placeToday(list, 'old', TODAY)).toBeNull();
    expect(placeToday(list, 'missing', TODAY)).toBeNull();
  });

  it('finds the ids that are new', () => {
    expect(newIds([make()], [make(), make({ id: 'z' })])).toEqual(['z']);
  });
});

describe('entersTopToday', () => {
  const full = Array.from({ length: 10 }, (_, i) =>
    make({ id: `f${i}`, score: 1000 + i * 100, secondsLeft: 10, at: i }),
  );
  const candidate = { mode: 'duo', level: 'normal', score: 0, secondsLeft: 5 } as const;

  it('never accepts zero', () => {
    expect(entersTopToday([], candidate, TODAY)).toBe(false);
  });

  it('accepts anything above zero while the top is not full', () => {
    expect(entersTopToday(full.slice(0, 9), { ...candidate, score: 10 }, TODAY)).toBe(true);
  });

  it('needs to beat the tenth when full', () => {
    expect(entersTopToday(full, { ...candidate, score: 999 }, TODAY)).toBe(false);
    expect(entersTopToday(full, { ...candidate, score: 1001 }, TODAY)).toBe(true);
  });

  it('breaks a tie with the seconds left, and loses on a full tie', () => {
    expect(entersTopToday(full, { ...candidate, score: 1000, secondsLeft: 10 }, TODAY)).toBe(false);
    expect(entersTopToday(full, { ...candidate, score: 1000, secondsLeft: 11 }, TODAY)).toBe(true);
  });

  it('ranks on the level of the game', () => {
    const low = { ...candidate, level: 'death', score: 10 } as const;
    expect(entersTopToday(full, { ...candidate, score: 10 }, TODAY)).toBe(false);
    expect(entersTopToday(full, low, TODAY)).toBe(true);
  });

  it('only looks at the same mode and today', () => {
    expect(entersTopToday(full, { ...candidate, mode: 'solo', score: 10 }, TODAY)).toBe(true);
    expect(entersTopToday(full, { ...candidate, score: 10 }, '2027-01-01')).toBe(true);
  });
});

describe('formatting', () => {
  it('formats points and rows', () => {
    expect(formatPoints(3850)).toBe('3,850');
    expect(formatPoints(50)).toBe('50');
    expect(formatRow(1, make())).toBe('#1  LUCA & MARA  3,850  3/3');
    expect(formatRow(2, make({ mode: 'solo', coach: '' }))).toBe('#2  LUCA  3,850  3/3');
  });

  it('gives the local day', () => {
    expect(localDay(new Date(2026, 11, 9, 23, 59).getTime())).toBe('2026-12-09');
  });
});

describe('legacy v1 archive', () => {
  const old = make({ id: 'old1' });
  const withV1 = () => {
    const storage = fakeStorage();
    storage.data.set(LEGACY_SCORES_KEY, JSON.stringify([old]));
    return storage;
  };

  it('reads v1 when v2 does not exist', () => {
    expect(loadScores(withV1())).toEqual([old]);
  });

  it('keeps v1 untouched and copies old and new into v2 on addScore', () => {
    const storage = withV1();
    const before = storage.data.get(LEGACY_SCORES_KEY);
    const added = make({ id: 'new1', score: 100 });
    addScore(storage, added);
    expect(storage.data.get(LEGACY_SCORES_KEY)).toBe(before);
    const v2 = JSON.parse(storage.data.get(SCORES_KEY) ?? '[]') as Score[];
    expect(v2.map((s) => s.id).sort()).toEqual(['new1', 'old1']);
  });

  it('counts only v2 when both exist', () => {
    const storage = withV1();
    const mine = make({ id: 'v2only' });
    storage.data.set(SCORES_KEY, JSON.stringify([mine]));
    expect(loadScores(storage)).toEqual([mine]);
  });

  it('returns empty for an empty v2 even if v1 has scores', () => {
    const storage = withV1();
    storage.data.set(SCORES_KEY, '[]');
    expect(loadScores(storage)).toEqual([]);
  });
});
