//! Tauri 命令层：命令名与前端 `src/lib/api.ts` 的 `tauriApi` 完全对应。
//!
//! 每个写入命令只接收一个 `input` 参数（`get_snapshot` 无参），
//! 加锁后把逻辑委托给 `repo`，并统一返回 `Result<T, String>`。

use tauri::{AppHandle, State};

use base64::Engine as _;

use crate::autostart::{
    get_autostart as read_autostart, set_autostart as write_autostart, AutoStartInfo,
};
use crate::automation;
use crate::backup;
use crate::db::Db;
use crate::models::*;
use crate::reminders;
use crate::repo;
use crate::storage;
use crate::usage::{self, UsageRuntime};

type CmdResult<T> = Result<T, String>;

#[tauri::command]
pub fn get_snapshot(db: State<'_, Db>) -> CmdResult<Snapshot> {
    let conn = db.lock()?;
    repo::get_snapshot(&conn)
}

// ---------------------------------------------------------------------------
// 自定义字段（V0.13.0）
// ---------------------------------------------------------------------------

/// 新建自定义字段。
#[tauri::command]
pub fn create_custom_field(
    db: State<'_, Db>,
    input: NewCustomFieldInput,
) -> CmdResult<CustomField> {
    let mut conn = db.lock()?;
    repo::create_custom_field(&mut conn, input)
}

/// 修改自定义字段：传入 options 时整体替换选项列表。
#[tauri::command]
pub fn update_custom_field(
    db: State<'_, Db>,
    input: UpdateCustomFieldInput,
) -> CmdResult<CustomField> {
    let mut conn = db.lock()?;
    repo::update_custom_field(&mut conn, input)
}

/// 删除自定义字段，并清理它在任务上的取值。
#[tauri::command]
pub fn delete_custom_field(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_custom_field(&mut conn, input)
}

/// 设置某张任务在一组字段上的取值，返回该任务当前的全部字段值。
#[tauri::command]
pub fn set_card_field_values(
    db: State<'_, Db>,
    input: SetCardFieldValuesInput,
) -> CmdResult<Vec<CardFieldValue>> {
    let mut conn = db.lock()?;
    repo::set_card_field_values(&mut conn, input)
}

// ---------------------------------------------------------------------------
// 保存的筛选视图（V0.13.1）
// ---------------------------------------------------------------------------

/// 读取某个看板的保存视图（内置视图在前）。
#[tauri::command]
pub fn get_saved_views(db: State<'_, Db>, board_id: String) -> CmdResult<Vec<SavedView>> {
    let conn = db.lock()?;
    repo::get_saved_views(&conn, &board_id)
}

/// 新建保存视图。
#[tauri::command]
pub fn create_saved_view(db: State<'_, Db>, input: NewSavedViewInput) -> CmdResult<SavedView> {
    let mut conn = db.lock()?;
    repo::create_saved_view(&mut conn, input)
}

/// 修改保存视图。
#[tauri::command]
pub fn update_saved_view(db: State<'_, Db>, input: UpdateSavedViewInput) -> CmdResult<SavedView> {
    let mut conn = db.lock()?;
    repo::update_saved_view(&mut conn, input)
}

/// 删除保存视图。
#[tauri::command]
pub fn delete_saved_view(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_saved_view(&mut conn, input)
}

#[tauri::command]
pub fn create_board(db: State<'_, Db>, input: NewBoardInput) -> CmdResult<Board> {
    let mut conn = db.lock()?;
    repo::create_board(&mut conn, input)
}

#[tauri::command]
pub fn update_board(db: State<'_, Db>, input: UpdateBoardInput) -> CmdResult<Board> {
    let mut conn = db.lock()?;
    repo::update_board(&mut conn, input)
}

#[tauri::command]
pub fn delete_board(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_board(&mut conn, input)
}

#[tauri::command]
pub fn create_list(db: State<'_, Db>, input: NewListInput) -> CmdResult<List> {
    let mut conn = db.lock()?;
    repo::create_list(&mut conn, input)
}

#[tauri::command]
pub fn update_list(db: State<'_, Db>, input: UpdateListInput) -> CmdResult<List> {
    let mut conn = db.lock()?;
    repo::update_list(&mut conn, input)
}

#[tauri::command]
pub fn delete_list(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_list(&mut conn, input)
}

#[tauri::command]
pub fn create_card(db: State<'_, Db>, input: NewCardInput) -> CmdResult<Card> {
    let mut conn = db.lock()?;
    repo::create_card(&mut conn, input)
}

#[tauri::command]
pub fn update_card(db: State<'_, Db>, input: UpdateCardInput) -> CmdResult<Card> {
    let mut conn = db.lock()?;
    // 自动化（完成规则、重复任务滚动）已在 repo 层随主写入一起执行，
    // 失败只记录日志，不影响这里返回的任务。
    repo::update_card(&mut conn, input)
}

#[tauri::command]
pub fn delete_card(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_card(&mut conn, input)
}

#[tauri::command]
pub fn move_card(db: State<'_, Db>, input: MoveCardInput) -> CmdResult<Card> {
    let mut conn = db.lock()?;
    // 移动触发的本地规则已在 repo 层执行。
    repo::move_card(&mut conn, input)
}

// ---------------------------------------------------------------------------
// 回收站（V0.3）
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_trash(db: State<'_, Db>) -> CmdResult<Vec<Card>> {
    let conn = db.lock()?;
    repo::get_trash(&conn)
}

#[tauri::command]
pub fn restore_card(db: State<'_, Db>, input: IdInput) -> CmdResult<Card> {
    let mut conn = db.lock()?;
    repo::restore_card(&mut conn, input)
}

#[tauri::command]
pub fn purge_card(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::purge_card(&mut conn, input)
}

#[tauri::command]
pub fn empty_trash(db: State<'_, Db>) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::empty_trash(&mut conn)
}

#[tauri::command]
pub fn add_inbox_item(db: State<'_, Db>, input: AddInboxInput) -> CmdResult<InboxItem> {
    let mut conn = db.lock()?;
    repo::add_inbox_item(&mut conn, input)
}

#[tauri::command]
pub fn delete_inbox_item(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_inbox_item(&mut conn, input)
}

#[tauri::command]
pub fn convert_inbox_item(db: State<'_, Db>, input: ConvertInboxInput) -> CmdResult<Card> {
    let mut conn = db.lock()?;
    repo::convert_inbox_item(&mut conn, input)
}

// ---------------------------------------------------------------------------
// 任务依赖（V0.4）
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn set_card_dependencies(
    db: State<'_, Db>,
    input: SetDependenciesInput,
) -> CmdResult<Vec<CardDependency>> {
    let mut conn = db.lock()?;
    repo::set_card_dependencies(&mut conn, input)
}

// ---------------------------------------------------------------------------
// 看板集（V0.5.4）
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn create_board_set(db: State<'_, Db>, input: NewBoardSetInput) -> CmdResult<BoardSet> {
    let mut conn = db.lock()?;
    repo::create_board_set(&mut conn, input)
}

#[tauri::command]
pub fn update_board_set(db: State<'_, Db>, input: UpdateBoardSetInput) -> CmdResult<BoardSet> {
    let mut conn = db.lock()?;
    repo::update_board_set(&mut conn, input)
}

#[tauri::command]
pub fn delete_board_set(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_board_set(&mut conn, input)
}

// ---------------------------------------------------------------------------
// 目标（V0.6）
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn create_goal(db: State<'_, Db>, input: NewGoalInput) -> CmdResult<Goal> {
    let mut conn = db.lock()?;
    repo::create_goal(&mut conn, input)
}

#[tauri::command]
pub fn update_goal(db: State<'_, Db>, input: UpdateGoalInput) -> CmdResult<Goal> {
    let mut conn = db.lock()?;
    repo::update_goal(&mut conn, input)
}

#[tauri::command]
pub fn delete_goal(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_goal(&mut conn, input)
}

/// 打开 GitHub 发布页；白名单限制避免任意 URL 被外部命令执行。
fn is_allowed_release_url(url: &str) -> bool {
    url == "https://github.com/Lemostic/tideline"
        || url.starts_with("https://github.com/Lemostic/tideline/")
}

#[tauri::command]
pub fn open_external(url: String) -> CmdResult<()> {
    if !is_allowed_release_url(&url) {
        return Err("只允许打开发布页链接".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|error| format!("打开浏览器失败：{error}"))?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        return Err("当前平台暂不支持自动打开浏览器".to_string());
    }
    Ok(())
}

#[tauri::command]
pub fn get_autostart() -> CmdResult<AutoStartInfo> {
    read_autostart()
}

#[tauri::command]
pub fn set_autostart(enabled: bool) -> CmdResult<AutoStartInfo> {
    write_autostart(enabled)
}

// ---------------------------------------------------------------------------
// 项目组（V0.8）
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn create_project(db: State<'_, Db>, input: NewProjectInput) -> CmdResult<Project> {
    let mut conn = db.lock()?;
    repo::create_project(&mut conn, input)
}

#[tauri::command]
pub fn update_project(db: State<'_, Db>, input: UpdateProjectInput) -> CmdResult<Project> {
    let mut conn = db.lock()?;
    repo::update_project(&mut conn, input)
}

#[tauri::command]
pub fn delete_project(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_project(&mut conn, input)
}

#[tauri::command]
pub fn create_project_meta(
    db: State<'_, Db>,
    input: NewProjectMetaInput,
) -> CmdResult<ProjectMetaField> {
    let mut conn = db.lock()?;
    repo::create_project_meta(&mut conn, input)
}

#[tauri::command]
pub fn update_project_meta(
    db: State<'_, Db>,
    input: UpdateProjectMetaInput,
) -> CmdResult<ProjectMetaField> {
    let mut conn = db.lock()?;
    repo::update_project_meta(&mut conn, input)
}

#[tauri::command]
pub fn delete_project_meta(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_project_meta(&mut conn, input)
}

#[tauri::command]
pub fn create_project_role(
    db: State<'_, Db>,
    input: NewProjectRoleInput,
) -> CmdResult<ProjectRole> {
    let mut conn = db.lock()?;
    repo::create_project_role(&mut conn, input)
}

#[tauri::command]
pub fn update_project_role(
    db: State<'_, Db>,
    input: UpdateProjectRoleInput,
) -> CmdResult<ProjectRole> {
    let mut conn = db.lock()?;
    repo::update_project_role(&mut conn, input)
}

#[tauri::command]
pub fn delete_project_role(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_project_role(&mut conn, input)
}

#[tauri::command]
pub fn create_team_member(
    db: State<'_, Db>,
    input: NewTeamMemberInput,
) -> CmdResult<TeamMember> {
    let mut conn = db.lock()?;
    repo::create_team_member(&mut conn, input)
}

#[tauri::command]
pub fn update_team_member(
    db: State<'_, Db>,
    input: UpdateTeamMemberInput,
) -> CmdResult<TeamMember> {
    let mut conn = db.lock()?;
    repo::update_team_member(&mut conn, input)
}

#[tauri::command]
pub fn delete_team_member(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_team_member(&mut conn, input)
}

#[tauri::command]
pub fn create_tenure(db: State<'_, Db>, input: NewTenureInput) -> CmdResult<MemberTenure> {
    let mut conn = db.lock()?;
    repo::create_tenure(&mut conn, input)
}

#[tauri::command]
pub fn update_tenure(db: State<'_, Db>, input: UpdateTenureInput) -> CmdResult<MemberTenure> {
    let mut conn = db.lock()?;
    repo::update_tenure(&mut conn, input)
}

#[tauri::command]
pub fn delete_tenure(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_tenure(&mut conn, input)
}

#[tauri::command]
pub fn create_overtime(db: State<'_, Db>, input: NewOvertimeInput) -> CmdResult<OvertimeRecord> {
    let mut conn = db.lock()?;
    repo::create_overtime(&mut conn, input)
}

#[tauri::command]
pub fn update_overtime(
    db: State<'_, Db>,
    input: UpdateOvertimeInput,
) -> CmdResult<OvertimeRecord> {
    let mut conn = db.lock()?;
    repo::update_overtime(&mut conn, input)
}

#[tauri::command]
pub fn delete_overtime(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_overtime(&mut conn, input)
}

#[tauri::command]
pub fn create_overtime_batch(
    db: State<'_, Db>,
    input: NewOvertimeBatchInput,
) -> CmdResult<Vec<OvertimeRecord>> {
    let mut conn = db.lock()?;
    repo::create_overtime_batch(&mut conn, input)
}

#[tauri::command]
pub fn update_overtime_status_batch(
    db: State<'_, Db>,
    input: OvertimeStatusBatchInput,
) -> CmdResult<Vec<OvertimeRecord>> {
    let mut conn = db.lock()?;
    repo::update_overtime_status_batch(&mut conn, input)
}

#[tauri::command]
pub fn delete_overtime_batch(db: State<'_, Db>, input: OvertimeIdsInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_overtime_batch(&mut conn, input)
}

#[tauri::command]
pub fn create_performance(
    db: State<'_, Db>,
    input: NewPerformanceInput,
) -> CmdResult<PerformanceRecord> {
    let mut conn = db.lock()?;
    repo::create_performance(&mut conn, input)
}

#[tauri::command]
pub fn update_performance(
    db: State<'_, Db>,
    input: UpdatePerformanceInput,
) -> CmdResult<PerformanceRecord> {
    let mut conn = db.lock()?;
    repo::update_performance(&mut conn, input)
}

#[tauri::command]
pub fn delete_performance(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_performance(&mut conn, input)
}

#[tauri::command]
pub fn create_leave(db: State<'_, Db>, input: NewLeaveInput) -> CmdResult<LeaveRecord> {
    let mut conn = db.lock()?;
    repo::create_leave(&mut conn, input)
}

#[tauri::command]
pub fn update_leave(db: State<'_, Db>, input: UpdateLeaveInput) -> CmdResult<LeaveRecord> {
    let mut conn = db.lock()?;
    repo::update_leave(&mut conn, input)
}

#[tauri::command]
pub fn delete_leave(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let mut conn = db.lock()?;
    repo::delete_leave(&mut conn, input)
}

#[cfg(test)]
mod tests {
    use super::is_allowed_release_url;

    #[test]
    fn open_external_only_allows_release_urls() {
        assert!(is_allowed_release_url(
            "https://github.com/Lemostic/tideline/releases/tag/v0.6.1"
        ));
        assert!(is_allowed_release_url("https://github.com/Lemostic/tideline"));
        assert!(!is_allowed_release_url("https://example.com"));
        assert!(!is_allowed_release_url(
            "https://github.com/Lemostic/tideline.evil.example/releases"
        ));
        assert!(!is_allowed_release_url("javascript:alert(1)"));
    }
}

// ---------------------------------------------------------------------------
// 备份 / 恢复（V0.4）
// ---------------------------------------------------------------------------

/// 导出全量 JSON 备份到用户「文档」目录，返回实际文件路径与统计。
#[tauri::command]
pub fn export_backup(db: State<'_, Db>) -> CmdResult<BackupExport> {
    let conn = db.lock()?;
    let backup = backup::build(&conn)?;
    let json = serde_json::to_string_pretty(&backup)
        .map_err(|error| format!("备份序列化失败：{error}"))?;
    let path = backup::default_export_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| format!("创建备份目录失败：{error}"))?;
    }
    std::fs::write(&path, json).map_err(|error| format!("写入备份文件失败：{error}"))?;
    Ok(BackupExport {
        path: path.to_string_lossy().into_owned(),
        summary: backup.summary(),
    })
}

/// 从 JSON 文本恢复全量数据；校验失败或写入失败时事务回滚。
#[tauri::command]
pub fn import_backup(db: State<'_, Db>, input: ImportBackupInput) -> CmdResult<BackupSummary> {
    // 本地单机工具的备份不会太大，限制上限避免误选超大文件把进程卡死。
    if input.json.len() > 100 * 1024 * 1024 {
        return Err("备份文件超过 100MB，已拒绝导入".to_string());
    }
    let backup: BackupFile = serde_json::from_str(&input.json)
        .map_err(|error| format!("备份文件不是有效的 JSON：{error}"))?;
    let mut conn = db.lock()?;
    backup::restore(&mut conn, &backup)
}

// ---------------------------------------------------------------------------
// 数据存储目录（V0.5）
// ---------------------------------------------------------------------------

#[tauri::command]
pub fn get_storage_info(app: AppHandle) -> CmdResult<storage::StorageInfo> {
    storage::info(&app)
}

/// 打开原生文件夹选择框；取消返回 null。
#[tauri::command]
pub fn pick_data_directory(app: AppHandle) -> CmdResult<Option<String>> {
    Ok(storage::pick_folder(&app).map(|path| path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn change_data_directory(
    app: AppHandle,
    db: State<'_, Db>,
    input: ChangeDataDirInput,
) -> CmdResult<storage::StorageInfo> {
    storage::change_data_directory(&app, &db, std::path::Path::new(input.path.trim()))
}

#[tauri::command]
pub fn reset_data_directory(
    app: AppHandle,
    db: State<'_, Db>,
) -> CmdResult<storage::StorageInfo> {
    let target = storage::default_dir(&app)?;
    storage::change_data_directory(&app, &db, &target)
}

// ---------------------------------------------------------------------------
// 需求文档读取（V0.9）
// ---------------------------------------------------------------------------

/// 需求文档大小上限 2 MB：超出直接拒绝，避免一次性把超大文件读进内存。
const MAX_REQUIREMENT_FILE_BYTES: u64 = 2 * 1024 * 1024;

/// 打开原生文件选择框读取需求文档（.md/.txt）；用户取消时返回 null。
#[tauri::command]
pub fn pick_requirement_file() -> CmdResult<Option<PickedTextFile>> {
    let Some(path) = rfd::FileDialog::new()
        .set_title("选择需求文档")
        .add_filter("需求文档", &["md", "markdown", "txt"])
        .pick_file()
    else {
        return Ok(None);
    };

    let meta =
        std::fs::metadata(&path).map_err(|error| format!("读取文件信息失败：{error}"))?;
    if meta.len() > MAX_REQUIREMENT_FILE_BYTES {
        return Err("需求文档超过 2 MB，请拆分后再导入".to_string());
    }

    let content =
        std::fs::read_to_string(&path).map_err(|error| format!("读取文件失败：{error}"))?;
    let name = path
        .file_name()
        .map(|value| value.to_string_lossy().into_owned())
        .unwrap_or_else(|| "需求文档".to_string());

    Ok(Some(PickedTextFile { name, content }))
}

// ---------------------------------------------------------------------------
// Excel 导入（V0.15.0）
// ---------------------------------------------------------------------------

/// 一次性创建看板与它的看板列（导入 Excel 用）；整件事在一个事务里完成。
#[tauri::command]
pub fn create_board_with_lists(
    db: State<'_, Db>,
    input: NewBoardWithListsInput,
) -> CmdResult<CreatedBoardWithLists> {
    let mut conn = db.lock()?;
    repo::create_board_with_lists(&mut conn, input)
}

/// 保存二进制文件（导入模板）；用户取消保存时返回空路径。
#[tauri::command]
pub fn save_binary_file(input: SaveBinaryFileInput) -> CmdResult<SavedBinaryFile> {
    let file_name = input.file_name.trim();
    if file_name.is_empty() {
        return Err("文件名不能为空".to_string());
    }
    let Some(path) = rfd::FileDialog::new()
        .set_title("保存导入模板")
        .set_file_name(file_name)
        .save_file()
    else {
        return Ok(SavedBinaryFile { path: String::new() });
    };

    let bytes = base64::engine::general_purpose::STANDARD
        .decode(input.base64.as_bytes())
        .map_err(|error| format!("模板数据解码失败：{error}"))?;
    std::fs::write(&path, &bytes).map_err(|error| format!("写入文件失败：{error}"))?;

    Ok(SavedBinaryFile {
        path: path.to_string_lossy().into_owned(),
    })
}

// ---------------------------------------------------------------------------
// 桌面软件使用统计（V0.10）
// ---------------------------------------------------------------------------

/// 使用统计总览；`from` / `to` 缺省按「今天」处理，区间为闭区间。
#[tauri::command]
pub fn get_usage_overview(db: State<'_, Db>, input: UsageRangeInput) -> CmdResult<UsageOverview> {
    let conn = db.lock()?;
    usage::get_overview(&conn, &input)
}

/// 应用清单（全量），附带全时段累计使用时长。
#[tauri::command]
pub fn get_usage_apps(db: State<'_, Db>) -> CmdResult<Vec<UsageApp>> {
    let conn = db.lock()?;
    usage::list_apps(&conn)
}

/// 设置某个应用是否纳入统计。
#[tauri::command]
pub fn set_usage_app_included(
    db: State<'_, Db>,
    input: UsageAppIncludedInput,
) -> CmdResult<UsageApp> {
    let conn = db.lock()?;
    usage::set_app_included(&conn, &input)
}

/// 读取使用统计设置（暂停开关、空闲阈值）。
#[tauri::command]
pub fn get_usage_settings(db: State<'_, Db>) -> CmdResult<UsageSettings> {
    let conn = db.lock()?;
    usage::get_settings(&conn)
}

/// 更新使用统计设置：只更新传入的字段，并立即同步给正在运行的采样器。
#[tauri::command]
pub fn set_usage_settings(
    db: State<'_, Db>,
    runtime: State<'_, UsageRuntime>,
    input: UsageSettingsInput,
) -> CmdResult<UsageSettings> {
    let conn = db.lock()?;
    let settings = usage::set_settings(&conn, &input)?;
    // 数据库是持久化真相，运行时状态只是给采样线程用的即时副本。
    runtime.set_paused(settings.paused);
    runtime.set_idle_threshold_seconds(settings.idle_threshold_seconds);
    Ok(settings)
}

/// 清空使用记录：只清 `usage_daily`，保留应用清单与设置。
#[tauri::command]
pub fn clear_usage_records(db: State<'_, Db>) -> CmdResult<()> {
    let conn = db.lock()?;
    usage::clear_records(&conn)
}

// ---------------------------------------------------------------------------
// 自动化与提醒（V0.11）
// ---------------------------------------------------------------------------

/// 某张任务的最近活动（倒序）。
#[tauri::command]
pub fn get_card_activity(db: State<'_, Db>, input: IdInput) -> CmdResult<Vec<CardActivity>> {
    let conn = db.lock()?;
    automation::get_card_activity(&conn, &input.id, 100)
}

/// 全部重复配置。
#[tauri::command]
pub fn get_recurrences(db: State<'_, Db>) -> CmdResult<Vec<Recurrence>> {
    let conn = db.lock()?;
    automation::get_recurrences(&conn)
}

/// 新建重复配置（同一张任务只保留一条）。
#[tauri::command]
pub fn create_recurrence(
    db: State<'_, Db>,
    input: NewRecurrenceInput,
) -> CmdResult<Recurrence> {
    let mut conn = db.lock()?;
    automation::create_recurrence(&mut conn, input)
}

/// 修改重复配置。
#[tauri::command]
pub fn update_recurrence(
    db: State<'_, Db>,
    id: String,
    patch: RecurrencePatch,
) -> CmdResult<Recurrence> {
    let mut conn = db.lock()?;
    automation::update_recurrence(&mut conn, &id, patch)
}

/// 删除重复配置。
#[tauri::command]
pub fn delete_recurrence(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let conn = db.lock()?;
    automation::delete_recurrence(&conn, &input.id)
}

/// 全部本地规则。
#[tauri::command]
pub fn get_automation_rules(db: State<'_, Db>) -> CmdResult<Vec<AutomationRule>> {
    let conn = db.lock()?;
    automation::get_automation_rules(&conn)
}

/// 新建本地规则。
#[tauri::command]
pub fn create_automation_rule(
    db: State<'_, Db>,
    input: NewAutomationRuleInput,
) -> CmdResult<AutomationRule> {
    let mut conn = db.lock()?;
    automation::create_automation_rule(&mut conn, input)
}

/// 修改本地规则。
#[tauri::command]
pub fn update_automation_rule(
    db: State<'_, Db>,
    id: String,
    patch: AutomationRulePatch,
) -> CmdResult<AutomationRule> {
    let mut conn = db.lock()?;
    automation::update_automation_rule(&mut conn, &id, patch)
}

/// 删除本地规则。
#[tauri::command]
pub fn delete_automation_rule(db: State<'_, Db>, input: IdInput) -> CmdResult<()> {
    let conn = db.lock()?;
    automation::delete_automation_rule(&conn, &input.id)
}

/// 读取提醒设置。
#[tauri::command]
pub fn get_notification_settings(db: State<'_, Db>) -> CmdResult<NotificationSettings> {
    let conn = db.lock()?;
    reminders::get_settings(&conn)
}

/// 更新提醒设置：只更新传入的字段。
#[tauri::command]
pub fn set_notification_settings(
    db: State<'_, Db>,
    input: NotificationSettingsInput,
) -> CmdResult<NotificationSettings> {
    let conn = db.lock()?;
    reminders::set_settings(&conn, &input)
}
