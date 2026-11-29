import { describe, expect, it } from 'vitest';
import {
  buildProjectInsights,
  buildProjectOverview,
  matchesProjectKeyword,
  overtimeMonthlyTrend,
  projectFilterCounts,
  projectOvertimeRanking,
  projectRoleDistribution,
  selectProjectInsights,
} from '@/lib/projectHub';
import type {
  LeaveRecord,
  MemberTenure,
  OvertimeRecord,
  PerformanceRecord,
  Project,
  ProjectMetaField,
  ProjectRole,
  TeamMember,
} from '@/lib/types';

const NOW = new Date('2026-11-29T09:00:00.000Z');

function project(id: string, overrides: Partial<Project> = {}): Project {
  return {
    id,
    name: `项目 ${id}`,
    description: '',
    color: '#3b82f6',
    status: 'active',
    starred: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
    ...overrides,
  };
}

function member(id: string, projectId: string, overrides: Partial<TeamMember> = {}): TeamMember {
  return {
    id,
    projectId,
    roleId: 'r-dev',
    name: id,
    role: 'dev',
    status: 'active',
    joinedAt: '2026-03-01',
    releasedAt: null,
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function overtime(
  id: string,
  projectId: string,
  date: string,
  hours: number,
  status: OvertimeRecord['status'],
): OvertimeRecord {
  return {
    id,
    projectId,
    memberId: 'm1',
    date,
    hours,
    status,
    absenceReason: status === 'absent' ? '临时有事' : '',
    note: '',
    createdAt: `${date}T00:00:00.000Z`,
    updatedAt: `${date}T00:00:00.000Z`,
  };
}

function performance(
  id: string,
  projectId: string,
  date: string,
  points: number,
): PerformanceRecord {
  return {
    id,
    projectId,
    memberId: 'm1',
    date,
    points,
    reason: '',
    category: 'other',
    note: '',
    createdAt: `${date}T00:00:00.000Z`,
  };
}

function leave(id: string, projectId: string, startDate: string, days: number): LeaveRecord {
  return {
    id,
    projectId,
    memberId: 'm1',
    startDate,
    endDate: startDate,
    days,
    leaveType: 'other',
    reason: '',
    note: '',
    createdAt: `${startDate}T00:00:00.000Z`,
    updatedAt: `${startDate}T00:00:00.000Z`,
  };
}

function tenure(id: string, memberId: string, projectId: string): MemberTenure {
  return {
    id,
    memberId,
    projectId,
    startedAt: '2026-11-01',
    endedAt: null,
    note: '',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  };
}

function role(id: string, projectId: string, name: string, color: string): ProjectRole {
  return {
    id,
    projectId,
    name,
    color,
    position: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const BASE = {
  projects: [project('p1')],
  teamMembers: [member('m1', 'p1'), member('m2', 'p1', { roleId: 'r-qa', status: 'released' })],
  overtimeRecords: [
    overtime('o1', 'p1', '2026-11-02', 8, 'done'),
    overtime('o2', 'p1', '2026-11-09', 6, 'absent'),
    overtime('o3', 'p1', '2026-11-16', 4, 'planned'),
    overtime('o4', 'p1', '2026-10-05', 8, 'done'),
  ],
  performanceRecords: [
    performance('pf1', 'p1', '2026-11-05', 3),
    performance('pf2', 'p1', '2026-11-06', -1),
    performance('pf3', 'p1', '2026-10-05', 5),
  ],
  leaveRecords: [leave('l1', 'p1', '2026-11-10', 2.5), leave('l2', 'p1', '2026-10-10', 1)],
  memberTenures: [tenure('t1', 'm1', 'p1')],
  projectMetaFields: [
    { id: 'mf1', projectId: 'p1', name: '阶段', value: '收尾', position: 0, createdAt: '', updatedAt: '' },
  ] as ProjectMetaField[],
  projectRoles: [
    role('r-dev', 'p1', '研发', '#3b82f6'),
    role('r-qa', 'p1', '测试', '#10b981'),
  ],
  now: NOW,
};

describe('buildProjectInsights', () => {
  it('累计口径：加班只算已出勤工时', () => {
    const insights = buildProjectInsights(BASE);
    const item = insights[0];
    expect(item.overtimeHours).toBe(16); // 11 月 8h + 10 月 8h
    expect(item.overtimeAbsent).toBe(1);
    expect(item.overtimePlanned).toBe(1);
    expect(item.overtimeCount).toBe(4);
    expect(item.absentRate).toBeCloseTo(0.25);
  });

  it('本月口径：只统计本月记录', () => {
    const insights = buildProjectInsights({ ...BASE, scope: 'month' });
    const item = insights[0];
    expect(item.overtimeHours).toBe(8);
    expect(item.overtimeCount).toBe(3);
    expect(item.performanceNet).toBe(2);
    expect(item.leaveDays).toBe(2.5);
  });

  it('统计在组 / 已释放、投入人天与元数据', () => {
    const insights = buildProjectInsights(BASE);
    const item = insights[0];
    expect(item.activeMembers).toBe(1);
    expect(item.releasedMembers).toBe(1);
    expect(item.tenureDays).toBe(29); // 11-01 到 11-29 含首尾
    expect(item.tenureSegments).toBe(1);
    expect(item.metaCount).toBe(1);
  });

  it('角色构成只统计在组成员，并兜底未分配角色', () => {
    const insights = buildProjectInsights({
      ...BASE,
      teamMembers: [member('m1', 'p1'), member('m3', 'p1', { roleId: 'gone' })],
    });
    expect(insights[0].roleCounts).toEqual([
      { roleId: 'r-dev', name: '研发', color: '#3b82f6', count: 1 },
      { roleId: 'unassigned', name: '未分配角色', color: '#64748b', count: 1 },
    ]);
  });

  it('最近动静取项目与台账记录的最大时间', () => {
    const insights = buildProjectInsights({
      ...BASE,
      projectMetaFields: [
        {
          id: 'mf1',
          projectId: 'p1',
          name: '阶段',
          value: '收尾',
          position: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-11-28T00:00:00.000Z',
        },
      ] as ProjectMetaField[],
    });
    expect(insights[0].lastActivityAt).toBe('2026-11-28T00:00:00.000Z');
  });
});

describe('buildProjectOverview', () => {
  it('跨项目汇总并对成员去重', () => {
    const insights = buildProjectInsights({
      ...BASE,
      projects: [project('p1'), project('p2')],
    });
    const overview = buildProjectOverview(insights, [
      member('m1', 'p1'),
      member('m2', 'p2'),
    ]);
    expect(overview.projectCount).toBe(2);
    expect(overview.activeProjects).toBe(2);
    expect(overview.distinctMembers).toBe(2);
    expect(overview.tenureDays).toBe(29);
  });
});

describe('筛选 / 排序 / 搜索', () => {
  const projects = [project('p1', { name: '潮线桌面端' }), project('p2', { name: '旧项目', status: 'archived' })];
  const insights = buildProjectInsights({ ...BASE, projects });

  it('筛选：进行中 / 已归档', () => {
    expect(selectProjectInsights(insights, { filter: 'active' })).toHaveLength(1);
    expect(selectProjectInsights(insights, { filter: 'archived' })[0].project.id).toBe('p2');
  });

  it('搜索命中名称与元数据', () => {
    expect(matchesProjectKeyword(insights[0], '桌面端', BASE.projectMetaFields)).toBe(true);
    expect(matchesProjectKeyword(insights[0], '收尾', BASE.projectMetaFields)).toBe(true);
    expect(matchesProjectKeyword(insights[0], '不存在', BASE.projectMetaFields)).toBe(false);
  });

  it('排序：加班最多', () => {
    const sorted = selectProjectInsights(insights, { sort: 'overtime-desc' });
    expect(sorted[0].project.id).toBe('p1');
  });

  it('筛选计数覆盖全部维度', () => {
    const counts = projectFilterCounts(insights);
    expect(counts.find((item) => item.key === 'all')?.count).toBe(2);
    expect(counts.find((item) => item.key === 'archived')?.count).toBe(1);
  });
});

describe('跨项目对比', () => {
  it('加班排行只保留有加班的项目', () => {
    const insights = buildProjectInsights({
      ...BASE,
      projects: [project('p1'), project('p2')],
    });
    const ranking = projectOvertimeRanking(insights);
    expect(ranking).toHaveLength(1);
    expect(ranking[0]).toMatchObject({ label: '项目 p1', value: 16 });
  });

  it('角色构成按角色名跨项目合并', () => {
    const insights = buildProjectInsights({
      ...BASE,
      projects: [project('p1'), project('p2')],
      teamMembers: [member('m1', 'p1'), member('m2', 'p2', { roleId: 'r-dev2' }), member('m3', 'p2', { roleId: 'r-dev2' })],
      projectRoles: [role('r-dev', 'p1', '研发', '#3b82f6'), role('r-dev2', 'p2', '研发', '#3b82f6')],
    });
    const distribution = projectRoleDistribution(insights);
    expect(distribution[0]).toMatchObject({ label: '研发', value: 3 });
  });

  it('加班趋势只累计已出勤并按月倒序排列', () => {
    const trend = overtimeMonthlyTrend(BASE.overtimeRecords, undefined, 3, NOW);
    expect(trend.map((point) => point.month)).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(trend[2].value).toBe(8);
    expect(trend[1].value).toBe(8);
    expect(trend[0].value).toBe(0);
  });
});
