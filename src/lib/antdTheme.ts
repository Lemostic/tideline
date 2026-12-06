/**
 * antd 主题桥:把潮线的主题系统(tokens.css 变量)映射成 antd 5 的 ThemeConfig。
 *
 * 主题仍由 theme.ts 的 resolveTheme 生成并写到 CSS 变量上,antd 组件通过这份
 * 派生配置跟随同一套预设/自定义主题;App.tsx 在 themeId/customTheme 变化时重建。
 */
import type { ThemeConfig } from 'antd';
import { resolveTheme, type ThemeBaseColors, type ThemeId } from './theme';

export function buildAntdTheme(themeId: ThemeId, custom: ThemeBaseColors): ThemeConfig {
  const palette = resolveTheme(themeId, custom).palette;
  const primary = palette['--primary'];
  const accent = palette['--accent'];

  return {
    token: {
      colorPrimary: primary,
      colorInfo: primary,
      colorLink: primary,
      colorSuccess: palette['--success'],
      colorWarning: accent,
      colorError: palette['--danger'],
      colorBgLayout: palette['--bg-app'],
      colorBgContainer: palette['--surface'],
      colorBgElevated: palette['--surface'],
      colorBgBase: palette['--bg-app'],
      colorText: palette['--ink'],
      colorTextSecondary: palette['--ink-2'],
      colorTextTertiary: palette['--muted'],
      colorTextQuaternary: palette['--faint'],
      colorBorder: palette['--line-strong'],
      colorBorderSecondary: palette['--line'],
      borderRadius: 10,
      /* 与 .input / .select / .btn 的 34px 对齐，输入控件整行等高 */
      controlHeight: 34,
      fontFamily: palette['--font-sans'] ?? undefined,
      fontSize: 13,
      boxShadow: palette['--shadow-md'],
      boxShadowSecondary: palette['--shadow-lg'],
    },
    components: {
      Button: {
        fontWeight: 550,
        primaryShadow: 'none',
        defaultShadow: 'none',
      },
      Modal: {
        headerBg: palette['--surface'],
        contentBg: palette['--surface'],
        titleFontSize: 15,
      },
      Drawer: {
        colorBgElevated: palette['--surface'],
      },
      Card: {
        headerBg: 'transparent',
      },
      Tag: {
        defaultBg: palette['--surface-muted'],
      },
      Select: {
        optionSelectedFontWeight: 600,
      },
      Popover: {
        titleMinWidth: 0,
      },
    },
  };
}
