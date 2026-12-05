import type {
  LeaveRecord,
  LeaveType,
  MemberTenure,
  OvertimeRecord,
  OvertimeStatus,
  PerformanceCategory,
  PerformanceRecord,
  Project,
  ProjectMetaField,
  ProjectRole,
  TeamMember,
} from './types';
import {
  addDaysKey,
  diffDays,
  endOfWeek,
  formatMonthDay,
  formatWeekday,
  parseDateKey,
  startOfWeek,
  toDateKey,
  type WeekStart,
} from './date';

export const PROJECT_COLORS = [
  '#0f766e',
  '#2f6fd0',
  '#9a6512',
  '#5a48c9',
  '#b84a62',
  '#3f7d4e',
  '#64748b',
] as const;

export const PERFORMANCE_CATEGORY_META: ReadonlyArray<{
  key: PerformanceCategory;
  label: string;
}> = [
  { key: 'delivery', label: '交付' },
  { key: 'quality', label: '质量' },
  { key: 'collaboration', label: '协作' },
  { key: 'other', label: '其他' },
];

export function performanceCategoryLabel(category: PerformanceCategory): string {
  return PERFORMANCE_CATEGORY_META.find((item) => item.key === category)?.label ?? '其他';
}

export function isWeekend(dateKey: string): boolean {
  const date = new Date(`${dateKey}T00:00:00`);
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function monthKey(date = new Date()): string {
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}`;
}

export function formatMonthCN(month: string): string {
  const [year, value] = month.split('-');
  return `${year} 年 ${Number(value)} 月`;
}

export function overtimeHoursInMonth(records: OvertimeRecord[], month: string): number {
  return (
    Math.round(
      records
        .filter((record) => record.date.startsWith(month) && record.status === 'done')
        .reduce((sum, record) => sum + record.hours, 0) * 10,
    ) / 10
  );
}

/** V0.13.2：未出勤原因长度上限，前端表单与数据层共用。 */
export const OVERTIME_ABSENCE_REASON_MAX = 200;

export const OVERTIME_STATUS_META: ReadonlyArray<{ key: OvertimeStatus; label: string }> = [
  { key: 'planned', label: '排班' },
  { key: 'done', label: '已出勤' },
  { key: 'absent', label: '未出勤' },
];

export function overtimeStatusLabel(status: OvertimeStatus): string {
  return OVERTIME_STATUS_META.find((item) => item.key === status)?.label ?? '排班';
}

/**
 * 校验未出勤原因：未出勤必须填写 1–200 字，其它状态不需要原因。
 * 返回错误文案，通过校验返回 null。
 */
export function validateOvertimeAbsenceReason(
  status: OvertimeStatus,
  reason: string,
): string | null {
  if (status !== 'absent') return null;
  const text = reason.trim();
  if (!text) return '请填写未出勤原因';
  // 与 Rust 侧 chars().count() 对齐，按 Unicode 码点计数，避免 emoji 边界口径不一致。
  if (Array.from(text).length > OVERTIME_ABSENCE_REASON_MAX) {
    return `未出勤原因最多 ${OVERTIME_ABSENCE_REASON_MAX} 字`;
  }
  return null;
}

/** 写库前归一：未出勤保留 trim 后的原因，其它状态一律清空，避免残留脏字段。 */
export function normalizeOvertimeAbsenceReason(status: OvertimeStatus, reason: string): string {
  return status === 'absent' ? reason.trim() : '';
}

/** 周末快捷日期：从今天（含）起往后数的最近几个周末日，用于一键选中。 */
export interface WeekendQuickDate {
  /** YYYY-MM-DD */
  date: string;
  /** 今天 / 明天 / 本周六 / 下周日，再往后的写成「12月12日 周六」 */
  label: string;
  /** label 是否是相对说法；为 true 时界面再补上具体日期 */
  relative: boolean;
}

/**
 * 取最近几个周末日（周六、周日），从今天起算、今天本身是周末也算在内。
 * 「本周 / 下周」按 weekStartsOn 判定，与设置里的周起始日一致。
 */
export function upcomingWeekendDays(
  today = todayKeyLocal(),
  weekStartsOn: WeekStart = 1,
  count = 4,
): WeekendQuickDate[] {
  const cursor = parseDateKey(today) ?? new Date();
  const weekOf = (key: string) =>
    toDateKey(startOfWeek(parseDateKey(key) ?? cursor, weekStartsOn));
  const thisWeek = weekOf(today);
  const nextWeek = addDaysKey(thisWeek, 7);
  const tomorrow = addDaysKey(today, 1);
  const result: WeekendQuickDate[] = [];
  // 最多往后扫三周，避免异常入参下死循环
  for (let step = 0; step < 21 && result.length < count; step += 1) {
    const date = toDateKey(cursor);
    if (isWeekend(date)) {
      const weekday = formatWeekday(date);
      const week = weekOf(date);
      if (date === today) {
        result.push({ date, label: '今天', relative: true });
      } else if (date === tomorrow) {
        result.push({ date, label: '明天', relative: true });
      } else if (week === thisWeek || week === nextWeek) {
        result.push({ date, label: `${week === thisWeek ? '本' : '下'}${weekday}`, relative: true });
      } else {
        result.push({ date, label: `${formatMonthDay(date)} ${weekday}`, relative: false });
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return result;
}

/** 批量添加将生成的记录条数：成员 × 日期，重复项只算一次。 */
export function overtimeBatchCount(
  memberIds: readonly string[],
  dates: readonly string[],
): number {
  const days = new Set(dates.map((date) => date.trim()).filter(Boolean));
  return new Set(memberIds).size * days.size;
}

/** 在所选日期里已经有加班记录的成员（按 memberIds 的顺序），批量添加时提示重复排班。 */
export function overtimeMembersAlreadyScheduled(
  records: OvertimeRecord[],
  memberIds: readonly string[],
  dates: readonly string[],
): string[] {
  const members = new Set(memberIds);
  const days = new Set(dates.map((date) => date.trim()).filter(Boolean));
  const hit = new Set<string>();
  for (const record of records) {
    if (members.has(record.memberId) && days.has(record.date)) hit.add(record.memberId);
  }
  return [...members].filter((memberId) => hit.has(memberId));
}

/** 批量切换状态时会被改动（状态或原因不同）的记录，用来决定按钮是否可用、要不要确认。 */
export function overtimeRecordsAffectedByStatus(
  records: OvertimeRecord[],
  status: OvertimeStatus,
  reason = '',
): OvertimeRecord[] {
  return records.filter((record) => record.status !== status || record.absenceReason !== reason);
}

export type SelectionState = 'none' | 'some' | 'all';

/** 一组记录的选中态：未选 / 部分 / 全选。 */
export function groupSelectionState(
  selected: ReadonlySet<string>,
  ids: readonly string[],
): SelectionState {
  if (ids.length === 0) return 'none';
  let hit = 0;
  for (const id of ids) {
    if (selected.has(id)) hit += 1;
  }
  return hit === 0 ? 'none' : hit === ids.length ? 'all' : 'some';
}

/** 切换一整组记录的选中状态：已全选则整组取消，否则整组选中。 */
export function toggleGroupSelection(
  selected: ReadonlySet<string>,
  ids: readonly string[],
): Set<string> {
  const next = new Set(selected);
  if (groupSelectionState(selected, ids) === 'all') {
    for (const id of ids) next.delete(id);
  } else {
    for (const id of ids) next.add(id);
  }
  return next;
}

/** 全部「已出勤」记录的工时合计（排班与未出勤不计入）。 */
export function overtimeDoneHours(records: OvertimeRecord[]): number {
  return records
    .filter((record) => record.status === 'done')
    .reduce((sum, record) => sum + record.hours, 0);
}

/** 未出勤记录条数。 */
export function overtimeAbsenceCount(records: OvertimeRecord[]): number {
  return records.filter((record) => record.status === 'absent').length;
}

/** 指定月份内未出勤记录条数。 */
export function overtimeAbsenceCountInMonth(records: OvertimeRecord[], month: string): number {
  return records.filter(
    (record) => record.status === 'absent' && record.date.startsWith(month),
  ).length;
}

export interface MemberPerformance {
  memberId: string;
  plus: number;
  minus: number;
  total: number;
  count: number;
}

export function performanceByMember(
  records: PerformanceRecord[],
  month?: string,
): MemberPerformance[] {
  const map = new Map<string, MemberPerformance>();
  for (const record of records) {
    if (month && !record.date.startsWith(month)) continue;
    const current = map.get(record.memberId) ?? {
      memberId: record.memberId,
      plus: 0,
      minus: 0,
      total: 0,
      count: 0,
    };
    if (record.points > 0) current.plus += record.points;
    else current.minus += Math.abs(record.points);
    current.total += record.points;
    current.count += 1;
    map.set(record.memberId, current);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || b.plus - a.plus);
}

export function activeMembers(members: TeamMember[]): TeamMember[] {
  return members.filter((member) => member.status === 'active');
}

export function releasedMembers(members: TeamMember[]): TeamMember[] {
  return members.filter((member) => member.status === 'released');
}

export function projectMembers(members: TeamMember[], projectId: string): TeamMember[] {
  return members.filter((member) => member.projectId === projectId);
}

export function projectOvertime(records: OvertimeRecord[], projectId: string): OvertimeRecord[] {
  return records.filter((record) => record.projectId === projectId);
}

export function projectPerformance(
  records: PerformanceRecord[],
  projectId: string,
): PerformanceRecord[] {
  return records.filter((record) => record.projectId === projectId);
}

export function projectMeta(
  fields: ProjectMetaField[],
  projectId: string,
): ProjectMetaField[] {
  return fields
    .filter((field) => field.projectId === projectId)
    .sort((a, b) => a.position - b.position);
}

export function projectRolesOf(roles: ProjectRole[], projectId: string): ProjectRole[] {
  return roles
    .filter((role) => role.projectId === projectId)
    .sort((a, b) => a.position - b.position);
}

export function roleName(roles: ProjectRole[], roleId: string): string {
  return roles.find((role) => role.id === roleId)?.name ?? '未分配角色';
}

export function roleColor(roles: ProjectRole[], roleId: string): string {
  return roles.find((role) => role.id === roleId)?.color ?? '#64748b';
}

export function projectOvertimeHours(records: OvertimeRecord[], projectId: string, month?: string) {
  return (month
    ? records.filter(
        (record) =>
          record.projectId === projectId &&
          record.status === 'done' &&
          record.date.startsWith(month),
      )
    : records.filter((record) => record.projectId === projectId && record.status === 'done')
  ).reduce((sum, record) => sum + record.hours, 0);
}

export function projectPerformanceNet(
  records: PerformanceRecord[],
  projectId: string,
  month?: string,
): number {
  return records
    .filter(
      (record) =>
        record.projectId === projectId && (!month || record.date.startsWith(month)),
    )
    .reduce((sum, record) => sum + record.points, 0);
}

export function activeProjectCount(projects: Project[]): number {
  return projects.filter((project) => project.status === 'active').length;
}

// ---------- 多段投入记录（V0.8.3） ----------

export function todayKeyLocal(date = new Date()): string {
  return `${date.getFullYear()}-${`${date.getMonth() + 1}`.padStart(2, '0')}-${`${date.getDate()}`.padStart(2, '0')}`;
}

export function projectTenures(tenures: MemberTenure[], projectId: string): MemberTenure[] {
  return tenures
    .filter((tenure) => tenure.projectId === projectId)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

export function memberTenuresOf(tenures: MemberTenure[], memberId: string): MemberTenure[] {
  return tenures
    .filter((tenure) => tenure.memberId === memberId)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id.localeCompare(b.id));
}

/** 含首尾日期；开放段按今天计算；未来段返回 0。 */
export function tenureDays(tenure: MemberTenure, asOf = todayKeyLocal()): number {
  const start = Date.parse(`${tenure.startedAt}T00:00:00Z`);
  const end = Date.parse(`${tenure.endedAt ?? asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.floor((end - start) / 86_400_000) + 1;
}

export function tenureIsActive(tenure: MemberTenure): boolean {
  return tenure.endedAt === null;
}

export function tenureOverlapsRange(
  tenure: MemberTenure,
  from: string,
  to: string,
): boolean {
  if (from && tenure.endedAt !== null && tenure.endedAt < from) return false;
  if (to && tenure.startedAt > to) return false;
  return true;
}

export interface MemberTenureSummary {
  member: TeamMember;
  segments: MemberTenure[];
  totalDays: number;
  active: boolean;
  firstStartedAt: string | null;
  latestEndedAt: string | null;
}

export function tenureSummaryForProject(
  tenures: MemberTenure[],
  members: TeamMember[],
  projectId: string,
  asOf = todayKeyLocal(),
): MemberTenureSummary[] {
  return members
    .filter((member) => member.projectId === projectId)
    .map((member) => {
      const segments = memberTenuresOf(tenures, member.id);
      return {
        member,
        segments,
        totalDays: segments.reduce((sum, tenure) => sum + tenureDays(tenure, asOf), 0),
        active: segments.some((tenure) => tenureIsActive(tenure)),
        firstStartedAt: segments[0]?.startedAt ?? null,
        latestEndedAt:
          [...segments]
            .map((tenure) => tenure.endedAt)
            .filter((value): value is string => Boolean(value))
            .sort()
            .at(-1) ?? null,
      };
    })
    .sort((a, b) => b.totalDays - a.totalDays || a.member.name.localeCompare(b.member.name));
}

export interface ProjectTenureStats {
  totalDays: number;
  activeMembers: number;
  historicalMembers: number;
  averageDays: number;
  segmentCount: number;
}

export function projectTenureStats(
  summaries: MemberTenureSummary[],
): ProjectTenureStats {
  const totalDays = summaries.reduce((sum, item) => sum + item.totalDays, 0);
  const activeMembers = summaries.filter((item) => item.active).length;
  const historicalMembers = summaries.length - activeMembers;
  return {
    totalDays,
    activeMembers,
    historicalMembers,
    averageDays: summaries.length > 0 ? Math.round(totalDays / summaries.length) : 0,
    segmentCount: summaries.reduce((sum, item) => sum + item.segments.length, 0),
  };
}

export function formatTenureRange(tenure: MemberTenure): string {
  return `${tenure.startedAt} → ${tenure.endedAt ?? '至今'}`;
}

// ---------- 请假记录（V0.16.0 / V0.16.1 改为纯记录口径） ----------

export const LEAVE_TYPE_META: ReadonlyArray<{ key: LeaveType; label: string }> = [
  { key: 'annual', label: '年假' },
  { key: 'sick', label: '病假' },
  { key: 'personal', label: '事假' },
  { key: 'compensatory', label: '调休' },
  { key: 'marriage', label: '婚假' },
  { key: 'maternity', label: '产假' },
  { key: 'bereavement', label: '丧假' },
  { key: 'other', label: '其他' },
];

/** 全部合法的请假类型键，备份解析与归一化共用。 */
export const LEAVE_TYPE_KEYS: ReadonlyArray<LeaveType> = LEAVE_TYPE_META.map(
  (item) => item.key,
);

export function leaveTypeLabel(type: LeaveType): string {
  return LEAVE_TYPE_META.find((item) => item.key === type)?.label ?? '其他';
}

/** 请假事由长度上限，前端表单与数据层共用。 */
export const LEAVE_REASON_MAX = 200;

/** 单条请假天数上限，防止误填。 */
export const LEAVE_DAYS_MAX = 366;

/** 请假天数允许的小数位数。 */
export const LEAVE_DAYS_DECIMALS = 2;

/** 请假天数四舍五入到两位小数，写库与展示共用同一口径。 */
export function roundLeaveDays(days: number): number {
  if (!Number.isFinite(days)) return 0;
  return Math.round(days * 100) / 100;
}

/** 格式化请假天数：去掉多余的小数零，例如 3 →「3」、3.50 →「3.5」。 */
export function formatLeaveDays(days: number): string {
  const rounded = roundLeaveDays(days);
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(LEAVE_DAYS_DECIMALS).replace(/0+$/, '').replace(/\.$/, '')}`;
}

/** 请假区间的自然日跨度（含首尾），仅作填写天数时的参考值。 */
export function leaveSpanDays(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const span = diffDays(startDate, endDate);
  if (span < 0) return 0;
  return span + 1;
}

/** 校验请假的日期区间：起止必填、结束不得早于开始、跨度不超过上限。 */
export function validateLeaveRange(startDate: string, endDate: string): string | null {
  if (!startDate) return '请选择请假开始日期';
  if (!endDate) return '请选择请假结束日期';
  const span = leaveSpanDays(startDate, endDate);
  if (span <= 0) return '结束日期不能早于开始日期';
  if (span > LEAVE_DAYS_MAX) return `请假区间不能超过 ${LEAVE_DAYS_MAX} 天`;
  return null;
}

/** 校验请假天数：必填、大于 0、不超过上限、最多两位小数。 */
export function validateLeaveDays(days: number): string | null {
  if (!Number.isFinite(days)) return '请填写请假天数';
  if (days <= 0) return '请假天数必须大于 0';
  if (days > LEAVE_DAYS_MAX) return `请假天数不能超过 ${LEAVE_DAYS_MAX} 天`;
  if (Math.abs(roundLeaveDays(days) - days) > 1e-9) {
    return `请假天数最多 ${LEAVE_DAYS_DECIMALS} 位小数`;
  }
  return null;
}

/**
 * 校验整条请假记录：
 * - 起止日期合法；
 * - 天数合法；
 * - 事由必填，1–200 字。
 * 通过校验返回 null，否则返回中文错误文案。
 */
export function validateLeaveInput(
  startDate: string,
  endDate: string,
  days: number,
  reason: string,
): string | null {
  const rangeError = validateLeaveRange(startDate, endDate);
  if (rangeError) return rangeError;
  const daysError = validateLeaveDays(days);
  if (daysError) return daysError;
  const text = reason.trim();
  if (!text) return '请填写请假事由';
  // 与 Rust 侧 chars().count() 对齐，按 Unicode 码点计数。
  if (Array.from(text).length > LEAVE_REASON_MAX) {
    return `请假事由最多 ${LEAVE_REASON_MAX} 字`;
  }
  return null;
}

export function projectLeave(records: LeaveRecord[], projectId: string): LeaveRecord[] {
  return records.filter((record) => record.projectId === projectId);
}

export function memberLeave(records: LeaveRecord[], memberId: string): LeaveRecord[] {
  return records.filter((record) => record.memberId === memberId);
}

/** 请假天数合计。 */
export function leaveDaysTotal(records: LeaveRecord[]): number {
  return roundLeaveDays(records.reduce((sum, record) => sum + record.days, 0));
}

/**
 * 指定月份内的请假天数合计。
 *
 * 天数由人工填写，已与日历天数解耦，因此不做跨月切分：
 * 整条记录按「请假开始日期所在月份」归属，口径简单且可解释。
 */
export function leaveDaysInMonth(records: LeaveRecord[], month: string): number {
  return roundLeaveDays(
    records
      .filter((record) => record.startDate.startsWith(month))
      .reduce((sum, record) => sum + record.days, 0),
  );
}

// ---------- 用户画像（V0.16.0） ----------

/** 画像标签的判定阈值，集中定义便于统一口径。 */
export const PORTRAIT_THRESHOLD = {
  /** 累计投入达到该人天视为投入稳定 */
  tenureDays: 30,
  /** 加班工时达到该小时数视为周末常驻 */
  overtimeHours: 40,
  /** 请假达到该天数视为请假期偏长 */
  leaveDays: 5,
} as const;

export interface MemberPortraitTag {
  key: string;
  label: string;
  tone: 'positive' | 'neutral' | 'warning';
}

export interface MemberPortrait {
  member: TeamMember;
  roleName: string;
  roleColor: string;
  /** 累计投入人天 */
  tenureDays: number;
  /** 投入段数 */
  tenureSegments: number;
  /** 当前是否在组 */
  active: boolean;
  /** 加班工时合计（只算已出勤） */
  overtimeHours: number;
  /** 周末排班条数 */
  overtimeScheduled: number;
  /** 周末已出勤条数 */
  overtimeDone: number;
  /** 周末未出勤条数 */
  overtimeAbsent: number;
  /** 周末出勤率 0–1；没有实际排班时为 null */
  attendanceRate: number | null;
  /** 累计请假天数 */
  leaveDays: number;
  /** 请假记录条数 */
  leaveCount: number;
  /** 画像标签 */
  tags: MemberPortraitTag[];
}

export interface PortraitSource {
  members: TeamMember[];
  tenures: MemberTenure[];
  overtime: OvertimeRecord[];
  leave: LeaveRecord[];
  roles: ProjectRole[];
}

/**
 * 按项目生成成员画像：只合并投入、加班、请假三个维度。
 * 绩效数据敏感且与画像无关，这里不做任何体现（V0.17.0 起）。
 */
export function memberPortraits(source: PortraitSource, projectId: string): MemberPortrait[] {
  const members = source.members.filter((member) => member.projectId === projectId);
  const tenures = source.tenures.filter((tenure) => tenure.projectId === projectId);
  const overtime = source.overtime.filter((record) => record.projectId === projectId);
  const leave = source.leave.filter((record) => record.projectId === projectId);

  const portraits = members.map((member) => {
    const segments = tenures.filter((tenure) => tenure.memberId === member.id);
    const memberOvertime = overtime.filter((record) => record.memberId === member.id);
    const memberLeaveRecords = leave.filter((record) => record.memberId === member.id);

    const totalDays = segments.reduce((sum, tenure) => sum + tenureDays(tenure), 0);
    const done = memberOvertime.filter((record) => record.status === 'done');
    const absent = memberOvertime.filter((record) => record.status === 'absent');
    const scheduled = memberOvertime.filter((record) => record.status === 'planned');
    const realized = done.length + absent.length;
    const leaveDays = leaveDaysTotal(memberLeaveRecords);

    const portrait: MemberPortrait = {
      member,
      roleName: roleName(source.roles, member.roleId),
      roleColor: roleColor(source.roles, member.roleId),
      tenureDays: totalDays,
      tenureSegments: segments.length,
      active: member.status === 'active',
      overtimeHours: Math.round(overtimeDoneHours(memberOvertime) * 10) / 10,
      overtimeScheduled: scheduled.length,
      overtimeDone: done.length,
      overtimeAbsent: absent.length,
      attendanceRate: realized > 0 ? done.length / realized : null,
      leaveDays,
      leaveCount: memberLeaveRecords.length,
      tags: [],
    };
    portrait.tags = portraitTags(portrait);
    return portrait;
  });

  return portraits.sort(
    (a, b) =>
      b.tenureDays - a.tenureDays ||
      b.overtimeHours - a.overtimeHours ||
      a.member.name.localeCompare(b.member.name),
  );
}

/** 由画像数据推导标签：只看投入与出勤，正向标签与需要关注的标签都写明依据。 */
export function portraitTags(portrait: MemberPortrait): MemberPortraitTag[] {
  const tags: MemberPortraitTag[] = [];
  if (portrait.active && portrait.tenureDays >= PORTRAIT_THRESHOLD.tenureDays) {
    tags.push({ key: 'stable', label: '投入稳定', tone: 'positive' });
  }
  if (portrait.active && portrait.tenureDays === 0) {
    tags.push({ key: 'newcomer', label: '新成员待投入', tone: 'neutral' });
  }
  if (!portrait.active && portrait.tenureDays > 0) {
    tags.push({ key: 'released', label: '已离组', tone: 'neutral' });
  }
  if (portrait.overtimeHours >= PORTRAIT_THRESHOLD.overtimeHours) {
    tags.push({ key: 'overtime-heavy', label: '周末常驻', tone: 'neutral' });
  }
  if (portrait.attendanceRate !== null && portrait.attendanceRate >= 0.9) {
    tags.push({ key: 'attendance-good', label: '出勤稳定', tone: 'positive' });
  }
  if (portrait.overtimeAbsent > portrait.overtimeDone && portrait.overtimeAbsent > 0) {
    tags.push({ key: 'attendance-bad', label: '周末缺席偏多', tone: 'warning' });
  }
  if (portrait.leaveDays >= PORTRAIT_THRESHOLD.leaveDays) {
    tags.push({ key: 'leave-long', label: '请假期偏长', tone: 'warning' });
  }
  return tags;
}

/** 需要关注的标签数量，用于在画像卡片上标出关注度。 */
export function portraitAttentionCount(portrait: MemberPortrait): number {
  return portrait.tags.filter((tag) => tag.tone === 'warning').length;
}

// ---------- 角色分组（V0.17.0） ----------

export interface RoleMemberGroup {
  /** null 表示「未分配角色」（角色可能已被删除） */
  role: ProjectRole | null;
  members: TeamMember[];
}

/**
 * 把成员按项目角色分组，角色按 position 排序。
 * includeEmpty 为 true 时保留没有成员的角色（便于展示角色结构）；
 * 未分配到有效角色的成员归入 role=null 的分组，排在最后。
 */
export function membersGroupedByRole(
  members: TeamMember[],
  roles: ProjectRole[],
  includeEmpty = false,
): RoleMemberGroup[] {
  const ordered = [...roles].sort(
    (a, b) => a.position - b.position || a.name.localeCompare(b.name),
  );
  const grouped = new Map<string, TeamMember[]>();
  const unassigned: TeamMember[] = [];
  for (const member of members) {
    const role = ordered.find((item) => item.id === member.roleId);
    if (!role) {
      unassigned.push(member);
      continue;
    }
    const list = grouped.get(role.id);
    if (list) list.push(member);
    else grouped.set(role.id, [member]);
  }
  const groups: RoleMemberGroup[] = ordered
    .map((role) => ({ role, members: grouped.get(role.id) ?? [] }))
    .filter((group) => includeEmpty || group.members.length > 0);
  if (unassigned.length > 0) groups.push({ role: null, members: unassigned });
  return groups;
}

export interface RoleTenureGroup {
  role: ProjectRole | null;
  summaries: MemberTenureSummary[];
  /** 该组投入人天合计 */
  totalDays: number;
}

/** 成员投入汇总按角色分组，组内沿用 tenureSummaryForProject 的排序。 */
export function tenureSummariesGroupedByRole(
  summaries: MemberTenureSummary[],
  roles: ProjectRole[],
): RoleTenureGroup[] {
  return membersGroupedByRole(
    summaries.map((summary) => summary.member),
    roles,
  ).map((group) => {
    const ids = new Set(group.members.map((member) => member.id));
    const groupSummaries = summaries.filter((summary) => ids.has(summary.member.id));
    return {
      role: group.role,
      summaries: groupSummaries,
      totalDays: groupSummaries.reduce((sum, item) => sum + item.totalDays, 0),
    };
  });
}

// ---------- 周末加班：按人 → 按月（V0.17.0 手风琴视图） ----------

export interface OvertimeMonthGroup {
  /** YYYY-MM */
  month: string;
  /** 按日期升序 */
  records: OvertimeRecord[];
  doneHours: number;
  doneCount: number;
  absentCount: number;
  plannedCount: number;
}

export interface OvertimeMemberGroup {
  member: TeamMember;
  /** 按月份倒序（当前月在前） */
  months: OvertimeMonthGroup[];
  doneHours: number;
  doneCount: number;
  absentCount: number;
  plannedCount: number;
  recordCount: number;
}

/**
 * 把加班记录整理成「人 → 月」两级分组：
 * 每人一张卡片，卡片内按月手风琴折叠；只包含有记录的成员，按累计工时排序。
 */
export function overtimeByMemberMonth(
  records: OvertimeRecord[],
  members: TeamMember[],
): OvertimeMemberGroup[] {
  const memberById = new Map(members.map((member) => [member.id, member]));
  const byMember = new Map<string, OvertimeRecord[]>();
  for (const record of records) {
    const list = byMember.get(record.memberId);
    if (list) list.push(record);
    else byMember.set(record.memberId, [record]);
  }
  return [...byMember.entries()]
    .map(([memberId, memberRecords]) => {
      const monthMap = new Map<string, OvertimeRecord[]>();
      for (const record of memberRecords) {
        const key = record.date.slice(0, 7) || '未知月份';
        const list = monthMap.get(key);
        if (list) list.push(record);
        else monthMap.set(key, [record]);
      }
      const months: OvertimeMonthGroup[] = [...monthMap.entries()]
        .map(([month, monthRecords]) => ({
          month,
          records: [...monthRecords].sort((a, b) => a.date.localeCompare(b.date)),
          doneHours: Math.round(overtimeHoursInMonth(monthRecords, month) * 10) / 10,
          doneCount: monthRecords.filter((record) => record.status === 'done').length,
          absentCount: monthRecords.filter((record) => record.status === 'absent').length,
          plannedCount: monthRecords.filter((record) => record.status === 'planned').length,
        }))
        .sort((a, b) => b.month.localeCompare(a.month));
      const member = memberById.get(memberId);
      return {
        member,
        months,
        doneHours: Math.round(overtimeDoneHours(memberRecords) * 10) / 10,
        doneCount: memberRecords.filter((record) => record.status === 'done').length,
        absentCount: memberRecords.filter((record) => record.status === 'absent').length,
        plannedCount: memberRecords.filter((record) => record.status === 'planned').length,
        recordCount: memberRecords.length,
      };
    })
    .filter((group): group is OvertimeMemberGroup => group.member !== null)
    .sort((a, b) => b.doneHours - a.doneHours || a.member.name.localeCompare(b.member.name));
}

/**
 * 把加班记录按月分组（不分人）：月份倒序，月内按日期升序。
 * 行上由调用方补充成员信息。
 */
export function overtimeByMonth(records: OvertimeRecord[]): OvertimeMonthGroup[] {
  const monthMap = new Map<string, OvertimeRecord[]>();
  for (const record of records) {
    const key = record.date.slice(0, 7) || '未知月份';
    const list = monthMap.get(key);
    if (list) list.push(record);
    else monthMap.set(key, [record]);
  }
  return [...monthMap.entries()]
    .map(([month, monthRecords]) => ({
      month,
      records: [...monthRecords].sort((a, b) => a.date.localeCompare(b.date)),
      doneHours: Math.round(overtimeHoursInMonth(monthRecords, month) * 10) / 10,
      doneCount: monthRecords.filter((record) => record.status === 'done').length,
      absentCount: monthRecords.filter((record) => record.status === 'absent').length,
      plannedCount: monthRecords.filter((record) => record.status === 'planned').length,
    }))
    .sort((a, b) => b.month.localeCompare(a.month));
}

// ---------- 绩效加减分：按月分组（V0.17.0 敏感信息遮罩） ----------

export interface PerformanceMonthGroup {
  /** YYYY-MM */
  month: string;
  /** 按日期倒序 */
  records: PerformanceRecord[];
  plus: number;
  /** 减分绝对值合计 */
  minus: number;
  net: number;
  count: number;
}

/** 绩效记录按月份分组倒序，月份内按日期倒序；聚合值可安全展示，明细受遮罩控制。 */
export function performanceByMonth(records: PerformanceRecord[]): PerformanceMonthGroup[] {
  const byMonth = new Map<string, PerformanceRecord[]>();
  for (const record of records) {
    const key = record.date.slice(0, 7) || '未知月份';
    const list = byMonth.get(key);
    if (list) list.push(record);
    else byMonth.set(key, [record]);
  }
  return [...byMonth.entries()]
    .map(([month, monthRecords]) => {
      const plus = monthRecords
        .filter((record) => record.points > 0)
        .reduce((sum, record) => sum + record.points, 0);
      const minus = monthRecords
        .filter((record) => record.points < 0)
        .reduce((sum, record) => sum + Math.abs(record.points), 0);
      const net = monthRecords.reduce((sum, record) => sum + record.points, 0);
      return {
        month,
        records: [...monthRecords].sort((a, b) => b.date.localeCompare(a.date)),
        plus: Math.round(plus * 10) / 10,
        minus: Math.round(minus * 10) / 10,
        net: Math.round(net * 10) / 10,
        count: monthRecords.length,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month));
}

// ---------- 请假记录：GitHub 式日历热力图（V0.17.0） ----------

export type LeaveCalendarDimension = 'year' | 'month' | 'week';

export interface LeaveHeatEntry {
  memberId: string;
  recordId: string;
  leaveType: LeaveType;
  /** 该条记录的手工填写请假天数（用于提示文案，不做日历切分） */
  days: number;
}

export interface LeaveHeatCell {
  date: string;
  /** 当日在请假中的成员数（同一天多条记录同成员只算一人） */
  count: number;
  entries: LeaveHeatEntry[];
}

/**
 * 把 [fromKey, toKey] 范围内的请假记录展开成日历单元格。
 * 一条记录只覆盖它与范围的交集（起止都要裁剪），封顶 LEAVE_DAYS_MAX 天防异常数据。
 */
export function leaveHeatCells(
  records: LeaveRecord[],
  fromKey: string,
  toKey: string,
): Map<string, LeaveHeatCell> {
  const cells = new Map<string, LeaveHeatCell>();
  for (const record of records) {
    // 与范围的交集：起点取较晚者、终点取较早者；无交集跳过
    const start = record.startDate > fromKey ? record.startDate : fromKey;
    const end = record.endDate < toKey ? record.endDate : toKey;
    const span = Math.min(leaveSpanDays(start, end), LEAVE_DAYS_MAX);
    if (span <= 0) continue;
    const cursor = parseDateKey(start);
    if (!cursor) continue;
    for (let i = 0; i < span; i += 1) {
      const key = toDateKey(cursor);
      if (key > end) break;
      const cell = cells.get(key);
      const entry: LeaveHeatEntry = {
        memberId: record.memberId,
        recordId: record.id,
        leaveType: record.leaveType,
        days: record.days,
      };
      if (cell) cell.entries.push(entry);
      else cells.set(key, { date: key, count: 1, entries: [entry] });
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  for (const cell of cells.values()) {
    cell.count = new Set(cell.entries.map((entry) => entry.memberId)).size;
  }
  return cells;
}

export interface LeaveCalendarMonthLabel {
  /** 该列在 weeks 中的下标 */
  col: number;
  /** 月份 YYYY-MM */
  month: string;
  label: string;
}

export interface LeaveCalendarGrid {
  fromKey: string;
  toKey: string;
  /** 每列一周，每周固定 7 格；范围之外的日期为 null */
  weeks: Array<Array<LeaveHeatCell | null>>;
  /** 每列开头遇到新的月份时记录一个标签（年视图当作月份刻度） */
  monthLabels: LeaveCalendarMonthLabel[];
}

function lastDayOfMonth(month: string): string {
  const [year, value] = month.split('-').map(Number);
  return toDateKey(new Date(year, value, 0));
}

/** 解析导航锚点：年视图传 YYYY、月视图传 YYYY-MM、周视图传 YYYY-MM-DD。 */
export function leaveCalendarRange(
  dimension: LeaveCalendarDimension,
  anchor: string,
  weekStartsOn: WeekStart,
): { fromKey: string; toKey: string } {
  if (dimension === 'year') {
    const year = Number(anchor.slice(0, 4)) || new Date().getFullYear();
    return { fromKey: `${year}-01-01`, toKey: `${year}-12-31` };
  }
  if (dimension === 'month') {
    const month = anchor.slice(0, 7) || monthKey();
    return { fromKey: `${month}-01`, toKey: lastDayOfMonth(month) };
  }
  const date = parseDateKey(anchor) ?? new Date();
  return {
    fromKey: toDateKey(startOfWeek(date, weekStartsOn)),
    toKey: toDateKey(endOfWeek(date, weekStartsOn)),
  };
}

/**
 * 生成 GitHub 式的周列日历网格：
 * 第一列从范围内第一周的周起点开始，范围外的日期补 null。
 */
export function leaveCalendarGrid(
  records: LeaveRecord[],
  dimension: LeaveCalendarDimension,
  anchor: string,
  weekStartsOn: WeekStart,
): LeaveCalendarGrid {
  const { fromKey, toKey } = leaveCalendarRange(dimension, anchor, weekStartsOn);
  const gridStart = toDateKey(startOfWeek(parseDateKey(fromKey) ?? new Date(), weekStartsOn));
  const gridEnd = toDateKey(endOfWeek(parseDateKey(toKey) ?? new Date(), weekStartsOn));
  const cells = leaveHeatCells(records, fromKey, toKey);

  const weeks: Array<Array<LeaveHeatCell | null>> = [];
  const monthLabels: LeaveCalendarMonthLabel[] = [];
  let cursor = parseDateKey(gridStart) ?? new Date();
  const end = parseDateKey(gridEnd) ?? new Date();
  let col = 0;
  let lastMonth = '';
  while (cursor <= end) {
    const week: Array<LeaveHeatCell | null> = [];
    for (let day = 0; day < 7; day += 1) {
      const key = toDateKey(cursor);
      const inRange = key >= fromKey && key <= toKey;
      // 范围内的格子始终存在（没有请假就是 count 0），范围外补 null 便于渲染留空
      week.push(inRange ? cells.get(key) ?? { date: key, count: 0, entries: [] } : null);
      cursor.setDate(cursor.getDate() + 1);
    }
    const firstInRange = week.find((cell) => cell !== null);
    if (firstInRange) {
      const month = firstInRange.date.slice(0, 7);
      if (month !== lastMonth) {
        monthLabels.push({ col, month, label: `${Number(month.slice(5))}月` });
        lastMonth = month;
      }
    }
    weeks.push(week);
    col += 1;
  }
  return { fromKey, toKey, weeks, monthLabels };
}

/** 当前日历范围内有重叠的请假记录（倒序），用于日历下方的明细列表。 */
export function leaveRecordsInRange(
  records: LeaveRecord[],
  fromKey: string,
  toKey: string,
): LeaveRecord[] {
  return records
    .filter((record) => record.startDate <= toKey && record.endDate >= fromKey)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || a.id.localeCompare(b.id));
}

/** 日历导航：返回上一格 / 下一格锚点。周 ±7 天，月 ±1 月，年 ±1 年。 */
export function shiftLeaveAnchor(
  dimension: LeaveCalendarDimension,
  anchor: string,
  offset: number,
): string {
  if (dimension === 'year') {
    const year = Number(anchor.slice(0, 4)) || new Date().getFullYear();
    return `${year + offset}`;
  }
  if (dimension === 'month') {
    const [year, month] = anchor.slice(0, 7).split('-').map(Number);
    const base = new Date(
      Number.isFinite(year) ? year : new Date().getFullYear(),
      (Number.isFinite(month) ? month : new Date().getMonth() + 1) - 1 + offset,
      1,
    );
    return monthKey(base);
  }
  const date = parseDateKey(anchor) ?? new Date();
  date.setDate(date.getDate() + offset * 7);
  return toDateKey(date);
}

/** 周视图标题：MM/DD – MM/DD。 */
export function leaveCalendarTitle(
  dimension: LeaveCalendarDimension,
  anchor: string,
): string {
  if (dimension === 'year') return `${anchor.slice(0, 4)} 年`;
  if (dimension === 'month') return formatMonthCN(anchor.slice(0, 7));
  const date = parseDateKey(anchor) ?? new Date();
  return formatMonthDay(toDateKey(date));
}

// ---------- 统计图表聚合（V0.17.0） ----------

/** 从 endMonth 起往前的 count 个月份 key，升序返回，例如 ['2025-12','2026-01'...]。 */
export function lastMonthKeys(endMonth: string, count: number): string[] {
  const keys: string[] = [];
  const [year, month] = endMonth.split('-').map(Number);
  const base = new Date(
    Number.isFinite(year) ? year : new Date().getFullYear(),
    (Number.isFinite(month) ? month : new Date().getMonth() + 1) - 1,
    1,
  );
  for (let i = count - 1; i >= 0; i -= 1) {
    const date = new Date(base.getFullYear(), base.getMonth() - i, 1);
    keys.push(monthKey(date));
  }
  return keys;
}

/** 各月已出勤加班工时合计（排班与未出勤不计入）。 */
export function overtimeHoursPerMonth(records: OvertimeRecord[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const record of records) {
    if (record.status !== 'done') continue;
    const key = record.date.slice(0, 7);
    map.set(key, Math.round(((map.get(key) ?? 0) + record.hours) * 10) / 10);
  }
  return map;
}

/** 各月请假天数合计（按请假开始日期归属月份）。 */
export function leaveDaysPerMonth(records: LeaveRecord[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const record of records) {
    const key = record.startDate.slice(0, 7);
    map.set(key, Math.round(((map.get(key) ?? 0) + record.days) * 100) / 100);
  }
  return map;
}

export interface RoleDistributionItem {
  roleId: string;
  name: string;
  color: string;
  count: number;
}

/** 在组成员的角色分布（含「未分配角色」兜底项），供环形图使用。 */
export function roleDistribution(
  members: TeamMember[],
  roles: ProjectRole[],
): RoleDistributionItem[] {
  return membersGroupedByRole(members.filter((member) => member.status === 'active'), roles).map(
    (group) => ({
      roleId: group.role?.id ?? 'unassigned',
      name: group.role?.name ?? '未分配角色',
      color: group.role?.color ?? '#64748b',
      count: group.members.length,
    }),
  );
}
