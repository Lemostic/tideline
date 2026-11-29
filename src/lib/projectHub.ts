/**
 * 项目空间聚合层（V0.19.0）。
 *
 * 项目空间列表页原本只有「在组人数 / 累计加班 / 元数据数 / 最近更新」四个读数，
 * 看起来像一张静态名录。这一层把它补成可比较、可下钻的项目台账：
 *
 * 1. 每个项目的完整口径：在组与已释放、投入人天、加班（累计/本月/未出勤）、
 *    绩效净分、请假天数、角色构成、未出勤占比；
 * 2. 跨项目的横向对比：加班排行、角色分布、近 12 个月趋势；
 * 3. 视图控制：搜索、状态筛选、排序、指标口径切换（累计 / 本月）。
 *
 * 全部纯函数，只读快照，单测锁死口径。
 */

import { formatMonthCN, lastMonthKeys, monthKey } from '@/lib/team';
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

/** 项目指标的统计口径：累计至今 / 仅本月。 */
export type ProjectMetricScope = 'all' | 'month';

export interface ProjectInsight {
  project: Project;
  /** 在组成员数 */
  activeMembers: number;
  /** 已释放成员数 */
  releasedMembers: number;
  /** 累计投入人天 */
  tenureDays: number;
  /** 投入段数 */
  tenureSegments: number;
  /** 累计已出勤加班工时 */
  overtimeHours: number;
  /** 未出勤条数 */
  overtimeAbsent: number;
  /** 排班中（未标记）条数 */
  overtimePlanned: number;
  /** 加班记录总条数 */
  overtimeCount: number;
  /** 绩效净分 */
  performanceNet: number;
  /** 绩效记录条数 */
  performanceCount: number;
  /** 请假天数合计 */
  leaveDays: number;
  /** 请假记录条数 */
  leaveCount: number;
  /** 自定义元数据条数 */
  metaCount: number;
  /** 自定义元数据字段（供列表页渲染 chips） */
  metaFields: ProjectMetaField[];
  /** 角色构成：角色 id → 在组人数 */
  roleCounts: Array<{ roleId: string; name: string; color: string; count: number }>;
  /** 最近一次有动静的时间（成员 / 加班 / 绩效 / 请假 / 元数据取大者） */
  lastActivityAt: string;
  /** 距最近一次动静的天数 */
  idleDays: number;
  /** 未出勤占比（未出勤条数 / 记录条数） */
  absentRate: number;
}

export interface ProjectOverview {
  projectCount: number;
  activeProjects: number;
  archivedProjects: number;
  activeMembers: number;
  releasedMembers: number;
  /** 累计投入人天 */
  tenureDays: number;
  overtimeHours: number;
  overtimeAbsent: number;
  performanceNet: number;
  leaveDays: number;
  /** 跨项目去重后的成员数 */
  distinctMembers: number;
}

export type ProjectSortKey =
  | 'updated-desc'
  | 'updated-asc'
  | 'title-asc'
  | 'members-desc'
  | 'overtime-desc'
  | 'tenure-desc'
  | 'leave-desc';

export interface ProjectSortOption {
  key: ProjectSortKey;
  label: string;
}

export const PROJECT_SORT_OPTIONS: ProjectSortOption[] = [
  { key: 'updated-desc', label: '最近更新' },
  { key: 'updated-asc', label: '最久未动' },
  { key: 'title-asc', label: '名称' },
  { key: 'members-desc', label: '在组人数最多' },
  { key: 'overtime-desc', label: '加班最多' },
  { key: 'tenure-desc', label: '投入人天最多' },
  { key: 'leave-desc', label: '请假天数最多' },
];

export type ProjectFilterKey = 'all' | 'active' | 'archived' | 'starred' | 'idle';

export interface ProjectFilterMeta {
  key: ProjectFilterKey;
  label: string;
  count: number;
}

function daysBetween(fromIso: string, toIso: string): number {
  const from = new Date(fromIso).getTime();
  const to = new Date(toIso).getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.max(0, Math.floor((to - from) / 86_400_000));
}

/** 累计投入人天：把每段投入记录的起止区间算成天数后求和。 */
function tenureDaysOf(tenures: MemberTenure[], now: Date): number {
  const today = `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, '0')}-${`${now.getDate()}`.padStart(2, '0')}`;
  let total = 0;
  for (const tenure of tenures) {
    const end = tenure.endedAt && tenure.endedAt < today ? tenure.endedAt : today;
    const start = new Date(`${tenure.startedAt}T00:00:00`);
    const finish = new Date(`${end}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(finish.getTime())) continue;
    const days = Math.floor((finish.getTime() - start.getTime()) / 86_400_000) + 1;
    if (days > 0) total += days;
  }
  return total;
}

/**
 * 算出每个项目的完整画像。
 *
 * @param scope 指标口径：all = 累计至今，month = 仅本月
 */
export function buildProjectInsights(input: {
  projects: Project[];
  teamMembers: TeamMember[];
  overtimeRecords: OvertimeRecord[];
  performanceRecords: PerformanceRecord[];
  leaveRecords: LeaveRecord[];
  memberTenures: MemberTenure[];
  projectMetaFields: ProjectMetaField[];
  projectRoles: ProjectRole[];
  scope?: ProjectMetricScope;
  now?: Date;
}): ProjectInsight[] {
  const {
    projects,
    teamMembers,
    overtimeRecords,
    performanceRecords,
    leaveRecords,
    memberTenures,
    projectMetaFields,
    projectRoles,
    scope = 'all',
    now = new Date(),
  } = input;
  const nowIso = now.toISOString();
  const month = monthKey(now);

  const byProject = <T extends { projectId: string }>(items: T[]) => {
    const map = new Map<string, T[]>();
    for (const item of items) {
      const list = map.get(item.projectId);
      if (list) list.push(item);
      else map.set(item.projectId, [item]);
    }
    return map;
  };
  const membersByProject = byProject(teamMembers);
  const overtimeByProject = byProject(overtimeRecords);
  const performanceByProject = byProject(performanceRecords);
  const leaveByProject = byProject(leaveRecords);
  const tenuresByProject = byProject(memberTenures);
  const metaByProject = byProject(projectMetaFields);
  const rolesByProject = byProject(projectRoles);

  return projects.map((project) => {
    const members = membersByProject.get(project.id) ?? [];
    const active = members.filter((member) => member.status === 'active');
    const released = members.filter((member) => member.status === 'released');

    const overtimeAll = overtimeByProject.get(project.id) ?? [];
    const overtime = scope === 'month'
      ? overtimeAll.filter((record) => record.date.startsWith(month))
      : overtimeAll;
    const performanceAll = performanceByProject.get(project.id) ?? [];
    const performance = scope === 'month'
      ? performanceAll.filter((record) => record.date.startsWith(month))
      : performanceAll;
    const leaveAll = leaveByProject.get(project.id) ?? [];
    const leave = scope === 'month'
      ? leaveAll.filter((record) => record.startDate.startsWith(month))
      : leaveAll;

    const tenures = tenuresByProject.get(project.id) ?? [];
    const meta = metaByProject.get(project.id) ?? [];
    const roles = rolesByProject.get(project.id) ?? [];

    const doneOvertime = overtime.filter((record) => record.status === 'done');
    const absentOvertime = overtime.filter((record) => record.status === 'absent');
    const plannedOvertime = overtime.filter((record) => record.status === 'planned');

    // 角色构成：只统计在组成员，角色已删除的成员归入「未分配角色」
    const roleCounts = roles
      .map((role) => ({
        roleId: role.id,
        name: role.name,
        color: role.color,
        count: active.filter((member) => member.roleId === role.id).length,
      }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-Hans-CN'));
    const unassigned = active.filter(
      (member) => !roles.some((role) => role.id === member.roleId),
    ).length;
    if (unassigned > 0) {
      roleCounts.push({
        roleId: 'unassigned',
        name: '未分配角色',
        color: '#64748b',
        count: unassigned,
      });
    }

    // 最近动静：取项目自身与四类台账里最新的时间
    let lastActivityAt = project.updatedAt;
    const consider = (value: string | undefined) => {
      if (value && value > lastActivityAt) lastActivityAt = value;
    };
    for (const record of overtime) consider(record.updatedAt);
    for (const record of performance) consider(record.createdAt);
    for (const record of leave) consider(record.updatedAt);
    for (const tenure of tenures) consider(tenure.updatedAt);
    for (const field of meta) consider(field.updatedAt);
    for (const member of members) consider(member.updatedAt);

    const overtimeCount = overtime.length;

    return {
      project,
      activeMembers: active.length,
      releasedMembers: released.length,
      tenureDays: tenureDaysOf(tenures, now),
      tenureSegments: tenures.length,
      overtimeHours:
        Math.round(doneOvertime.reduce((sum, record) => sum + record.hours, 0) * 10) / 10,
      overtimeAbsent: absentOvertime.length,
      overtimePlanned: plannedOvertime.length,
      overtimeCount,
      performanceNet:
        Math.round(performance.reduce((sum, record) => sum + record.points, 0) * 10) / 10,
      performanceCount: performance.length,
      leaveDays:
        Math.round(leave.reduce((sum, record) => sum + record.days, 0) * 100) / 100,
      leaveCount: leave.length,
      metaCount: meta.length,
      metaFields: meta,
      roleCounts,
      lastActivityAt,
      idleDays: daysBetween(lastActivityAt, nowIso),
      absentRate: overtimeCount === 0 ? 0 : absentOvertime.length / overtimeCount,
    };
  });
}

/** 项目整体汇总。 */
export function buildProjectOverview(
  insights: ProjectInsight[],
  teamMembers: TeamMember[],
): ProjectOverview {
  // 跨项目去重：一个成员可能同时在多个项目里，只算一次
  const projectIds = new Set(insights.map((item) => item.project.id));
  const distinctMembers = new Set(
    teamMembers
      .filter((member) => member.status === 'active' && projectIds.has(member.projectId))
      .map((member) => member.id),
  ).size;
  return {
    projectCount: insights.length,
    activeProjects: insights.filter((item) => item.project.status === 'active').length,
    archivedProjects: insights.filter((item) => item.project.status === 'archived').length,
    activeMembers: insights.reduce((sum, item) => sum + item.activeMembers, 0),
    releasedMembers: insights.reduce((sum, item) => sum + item.releasedMembers, 0),
    tenureDays: insights.reduce((sum, item) => sum + item.tenureDays, 0),
    overtimeHours: Math.round(insights.reduce((sum, item) => sum + item.overtimeHours, 0) * 10) / 10,
    overtimeAbsent: insights.reduce((sum, item) => sum + item.overtimeAbsent, 0),
    performanceNet: Math.round(insights.reduce((sum, item) => sum + item.performanceNet, 0) * 10) / 10,
    leaveDays: Math.round(insights.reduce((sum, item) => sum + item.leaveDays, 0) * 100) / 100,
    distinctMembers,
  };
}

/** 项目是否命中筛选。 */
export function matchesProjectFilter(
  insight: ProjectInsight,
  filter: ProjectFilterKey,
): boolean {
  switch (filter) {
    case 'active':
      return insight.project.status === 'active';
    case 'archived':
      return insight.project.status === 'archived';
    case 'starred':
      return insight.project.starred;
    case 'idle':
      return insight.idleDays >= 14;
    case 'all':
    default:
      return true;
  }
}

/** 项目是否命中搜索关键词（名称 / 说明 / 元数据）。 */
export function matchesProjectKeyword(
  insight: ProjectInsight,
  keyword: string,
  metaFields: ProjectMetaField[],
): boolean {
  const text = keyword.trim().toLowerCase();
  if (!text) return true;
  const meta = metaFields
    .filter((field) => field.projectId === insight.project.id)
    .map((field) => `${field.name} ${field.value}`.toLowerCase())
    .join(' ');
  return (
    insight.project.name.toLowerCase().includes(text) ||
    insight.project.description.toLowerCase().includes(text) ||
    meta.includes(text)
  );
}

/** 按排序维度排序项目画像。 */
export function sortProjectInsights(
  insights: ProjectInsight[],
  sort: ProjectSortKey,
): ProjectInsight[] {
  const sorted = [...insights];
  const byName = (a: ProjectInsight, b: ProjectInsight) =>
    a.project.name.localeCompare(b.project.name, 'zh-Hans-CN');
  switch (sort) {
    case 'updated-asc':
      sorted.sort((a, b) => a.lastActivityAt.localeCompare(b.lastActivityAt));
      break;
    case 'title-asc':
      sorted.sort(byName);
      break;
    case 'members-desc':
      sorted.sort((a, b) => b.activeMembers - a.activeMembers || byName(a, b));
      break;
    case 'overtime-desc':
      sorted.sort((a, b) => b.overtimeHours - a.overtimeHours || byName(a, b));
      break;
    case 'tenure-desc':
      sorted.sort((a, b) => b.tenureDays - a.tenureDays || byName(a, b));
      break;
    case 'leave-desc':
      sorted.sort((a, b) => b.leaveDays - a.leaveDays || byName(a, b));
      break;
    case 'updated-desc':
    default:
      sorted.sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt) || byName(a, b));
      break;
  }
  return sorted;
}

/** 组合筛选 + 搜索 + 排序。 */
export function selectProjectInsights(
  insights: ProjectInsight[],
  options: {
    keyword?: string;
    filter?: ProjectFilterKey;
    sort?: ProjectSortKey;
    metaFields?: ProjectMetaField[];
  },
): ProjectInsight[] {
  const keyword = options.keyword ?? '';
  const filter = options.filter ?? 'all';
  const sort = options.sort ?? 'updated-desc';
  const metaFields = options.metaFields ?? [];
  const matched = insights.filter(
    (item) =>
      matchesProjectFilter(item, filter) &&
      matchesProjectKeyword(item, keyword, metaFields),
  );
  return sortProjectInsights(matched, sort);
}

/** 各筛选项下的项目数量。 */
export function projectFilterCounts(insights: ProjectInsight[]): ProjectFilterMeta[] {
  const defs: Array<{ key: ProjectFilterKey; label: string }> = [
    { key: 'all', label: '全部' },
    { key: 'active', label: '进行中' },
    { key: 'archived', label: '已归档' },
    { key: 'starred', label: '星标' },
    { key: 'idle', label: '停滞' },
  ];
  return defs.map((item) => ({
    ...item,
    count: insights.filter((insight) => matchesProjectFilter(insight, item.key)).length,
  }));
}

/** 跨项目的加班排行，用于横向对比。 */
export function projectOvertimeRanking(
  insights: ProjectInsight[],
): Array<{ label: string; value: number; color: string }> {
  return insights
    .filter((item) => item.overtimeHours > 0)
    .map((item) => ({
      label: item.project.name,
      value: item.overtimeHours,
      color: item.project.color,
    }))
    .sort((a, b) => b.value - a.value);
}

/**
 * 跨项目的角色构成合计。
 *
 * 按角色名合并（不同项目里都叫「研发」的算同一类），
 * 这样环形图里每块就是一个角色，跨项目的人数直接相加。
 */
export function projectRoleDistribution(
  insights: ProjectInsight[],
): Array<{ label: string; value: number; color: string }> {
  const totals = new Map<string, { label: string; value: number; color: string }>();
  for (const insight of insights) {
    for (const role of insight.roleCounts) {
      const existing = totals.get(role.name);
      if (existing) existing.value += role.count;
      else
        totals.set(role.name, {
          label: role.name,
          value: role.count,
          color: role.color,
        });
    }
  }
  return [...totals.values()].sort((a, b) => b.value - a.value);
}

/**
 * 近 N 个月的加班工时趋势（跨全部项目合计）。
 * 返回的 label 用「2026 年 11 月」这种中文月份名，shortLabel 用「11 月」供图表横轴使用。
 */
export function overtimeMonthlyTrend(
  overtimeRecords: OvertimeRecord[],
  projectId?: string,
  count = 12,
  now: Date = new Date(),
): Array<{ month: string; label: string; shortLabel: string; value: number }> {
  const months = lastMonthKeys(monthKey(now), count);
  const scope = projectId
    ? overtimeRecords.filter((record) => record.projectId === projectId)
    : overtimeRecords;
  const buckets = new Map<string, number>();
  for (const month of months) buckets.set(month, 0);
  for (const record of scope) {
    if (record.status !== 'done') continue;
    const key = record.date.slice(0, 7);
    const current = buckets.get(key);
    if (current !== undefined) buckets.set(key, current + record.hours);
  }
  return months.map((month) => ({
    month,
    label: formatMonthCN(month),
    shortLabel: `${Number(month.slice(5))} 月`,
    value: Math.round((buckets.get(month) ?? 0) * 10) / 10,
  }));
}
