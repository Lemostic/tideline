import { describe, expect, it } from 'vitest';
import {
  boardFilterCounts,
  boardLabelDistribution,
  buildBoardInsights,
  buildBoardOverview,
  buildListInsights,
  groupBoardsBySet,
  matchesBoardKeyword,
  selectBoardInsights,
  sortBoardInsights,
} from '@/lib/boardHub';
import type { Board, BoardSet, Card, List } from '@/lib/types';

const NOW = new Date('2026-11-29T09:00:00.000Z');

function board(id: string, overrides: Partial<Board> = {}): Board {
  return {
    id,
    title: `看板 ${id}`,
    description: '',
    color: 'blue',
    starred: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
    ...overrides,
  };
}

function card(id: string, overrides: Partial<Card> = {}): Card {
  return {
    id,
    boardId: 'b1',
    listId: 'l1',
    parentCardId: null,
    title: `任务 ${id}`,
    description: '',
    dueDate: null,
    startDate: null,
    estimatedMinutes: null,
    actualMinutes: null,
    priority: null,
    completed: false,
    deletedAt: null,
    labels: [],
    position: 0,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function list(id: string, overrides: Partial<List> = {}): List {
  return {
    id,
    boardId: 'b1',
    title: `列 ${id}`,
    color: 'slate',
    wipLimit: null,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function boardSet(id: string, boardIds: string[]): BoardSet {
  return {
    id,
    title: `看板集 ${id}`,
    description: '',
    boardIds,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('buildBoardInsights', () => {
  it('只统计主任务，子任务单独计数', () => {
    const insights = buildBoardInsights(
      [board('b1')],
      [list('l1')],
      [
        card('c1', { completed: true }),
        card('c2'),
        card('c3', { parentCardId: 'c2' }),
      ],
      [],
      NOW,
    );
    expect(insights[0].total).toBe(2);
    expect(insights[0].completed).toBe(1);
    expect(insights[0].open).toBe(1);
    expect(insights[0].subtaskCount).toBe(1);
    expect(insights[0].completionRate).toBe(0.5);
  });

  it('统计逾期、本周到期与积压', () => {
    const insights = buildBoardInsights(
      [board('b1')],
      [list('l1')],
      [
        card('overdue', { dueDate: '2026-11-01' }),
        card('week', { dueDate: '2026-12-02' }),
        card('later', { dueDate: '2027-01-01' }),
        card('stale', { createdAt: '2026-09-01T00:00:00.000Z' }),
        card('fresh', { createdAt: '2026-11-25T00:00:00.000Z' }),
      ],
      [],
      NOW,
    );
    expect(insights[0].overdue).toBe(1);
    // 2026-11-29 是周日，周一起始时本周截止到 2026-12-05
    expect(insights[0].dueThisWeek).toBe(1);
    expect(insights[0].stale).toBe(1);
  });

  it('累计标签、工时与看板集归属', () => {
    const insights = buildBoardInsights(
      [board('b1')],
      [list('l1')],
      [
        card('c1', { labels: ['研发', '高风险'], estimatedMinutes: 60, actualMinutes: 90 }),
        card('c2', { labels: ['研发'] }),
      ],
      [boardSet('s1', ['b1'])],
      NOW,
    );
    expect(insights[0].labels).toEqual(['研发', '高风险']);
    expect(insights[0].estimatedMinutes).toBe(60);
    expect(insights[0].actualMinutes).toBe(90);
    expect(insights[0].boardSetIds).toEqual(['s1']);
    expect(insights[0].inBoardSet).toBe(true);
  });

  it('最近动静取看板与任务 updatedAt 的较大者', () => {
    const insights = buildBoardInsights(
      [board('b1', { updatedAt: '2026-01-01T00:00:00.000Z' })],
      [list('l1')],
      [card('c1', { updatedAt: '2026-11-28T00:00:00.000Z' })],
      [],
      NOW,
    );
    expect(insights[0].lastActivityAt).toBe('2026-11-28T00:00:00.000Z');
    expect(insights[0].idleDays).toBe(1);
  });
});

describe('buildBoardOverview', () => {
  it('汇总任务、逾期、停滞与空看板', () => {
    const boards = [board('b1'), board('b2'), board('b3')];
    const cards = [
      card('c1', { boardId: 'b1', completed: true }),
      card('c2', { boardId: 'b1', dueDate: '2026-11-01' }),
      card('c3', { boardId: 'b2' }),
    ];
    const insights = buildBoardInsights(boards, [list('l1')], cards, [], NOW);
    const overview = buildBoardOverview(insights, cards, NOW);
    expect(overview.boardCount).toBe(3);
    expect(overview.taskCount).toBe(3);
    expect(overview.completed).toBe(1);
    expect(overview.overdue).toBe(1);
    expect(overview.emptyBoards).toBe(1);
    expect(overview.activeBoards).toBe(2);
    expect(overview.completionRate).toBeCloseTo(1 / 3);
  });
});

describe('筛选 / 排序 / 搜索', () => {
  const boards = [
    board('b1', { title: '产品发布', starred: true }),
    board('b2', { title: '日常维护' }),
  ];
  const cards = [
    card('c1', { boardId: 'b1', completed: true }),
    card('c2', { boardId: 'b1', dueDate: '2026-11-01' }),
    card('c3', { boardId: 'b2' }),
  ];
  const insights = buildBoardInsights(boards, [list('l1')], cards, [], NOW);

  it('筛选：星标 / 逾期 / 空看板', () => {
    expect(selectBoardInsights(insights, { filter: 'starred' }).map((i) => i.board.id)).toEqual([
      'b1',
    ]);
    expect(selectBoardInsights(insights, { filter: 'overdue' }).map((i) => i.board.id)).toEqual([
      'b1',
    ]);
    expect(selectBoardInsights(insights, { filter: 'empty' }).map((i) => i.board.id)).toEqual([]);
    expect(selectBoardInsights(insights, { filter: 'done' }).map((i) => i.board.id)).toEqual([]);
  });

  it('搜索命中标题、描述与标签', () => {
    const withLabel = buildBoardInsights(
      [board('b3', { title: '运维' })],
      [list('l1')],
      [card('c1', { boardId: 'b3', labels: ['线上事故'] })],
      [],
      NOW,
    );
    expect(matchesBoardKeyword(withLabel[0], '运维')).toBe(true);
    expect(matchesBoardKeyword(withLabel[0], '事故')).toBe(true);
    expect(matchesBoardKeyword(withLabel[0], '不存在')).toBe(false);
  });

  it('排序：逾期最多 / 完成率最低', () => {
    const sorted = sortBoardInsights(insights, 'overdue-desc');
    expect(sorted[0].board.id).toBe('b1');
    const byProgress = sortBoardInsights(insights, 'progress-asc');
    expect(byProgress[0].board.id).toBe('b2');
  });

  it('筛选计数覆盖全部维度', () => {
    const counts = boardFilterCounts(insights);
    expect(counts.find((item) => item.key === 'all')?.count).toBe(2);
    expect(counts.find((item) => item.key === 'starred')?.count).toBe(1);
    expect(counts.find((item) => item.key === 'overdue')?.count).toBe(1);
  });
});

describe('groupBoardsBySet', () => {
  it('按看板集分组，未加入的归入兜底组', () => {
    const boards = [board('b1'), board('b2')];
    const insights = buildBoardInsights(
      boards,
      [list('l1')],
      [],
      [boardSet('s1', ['b1'])],
      NOW,
    );
    const groups = groupBoardsBySet(insights, [boardSet('s1', ['b1'])]);
    expect(groups.map((group) => group.label)).toEqual(['看板集 s1', '未加入看板集']);
    expect(groups[0].insights[0].board.id).toBe('b1');
    expect(groups[1].insights[0].board.id).toBe('b2');
  });
});

describe('buildListInsights', () => {
  it('统计每列负载并标出超出 WIP 上限', () => {
    const lists = [list('l1', { wipLimit: 1 }), list('l2')];
    const cards = [
      card('c1', { listId: 'l1' }),
      card('c2', { listId: 'l1', completed: true }),
      card('c3', { listId: 'l2' }),
    ];
    const result = buildListInsights(lists, cards, 'b1');
    expect(result[0]).toMatchObject({ total: 2, completed: 1, overWip: 1 });
    expect(result[1]).toMatchObject({ total: 1, completed: 0, overWip: 0 });
  });
});

describe('boardLabelDistribution', () => {
  it('统计标签在看板上的出现次数并倒序', () => {
    const boards = [board('b1'), board('b2')];
    const cards = [
      card('c1', { boardId: 'b1', labels: ['研发'] }),
      card('c2', { boardId: 'b2', labels: ['研发', '设计'] }),
    ];
    const insights = buildBoardInsights(boards, [list('l1')], cards, [], NOW);
    expect(boardLabelDistribution(insights)).toEqual([
      { label: '研发', count: 2 },
      { label: '设计', count: 1 },
    ]);
  });
});
