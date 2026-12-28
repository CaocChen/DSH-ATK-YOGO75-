# dsh-atk-yogo-75-pro 1.5.2 兼容更新说明

- 安装包：`dsh-atk-yogo-75-pro-1.5.2.tgz`
- 基线版本：1.5.1
- 目标环境：DSH `0.4.0-rc.1`
- 更新日期：2026-12-28

## 一、问题与结论

DSH 已升级到 `0.4.0-rc.1`，而 1.5.1 的 `package.json` 仍声明：

```json
"engines": { "dsh": "^0.3.0-rc.4" }
```

因此 DSH 0.4 在加载 bundle 时直接以 `incompatible-version` 拒绝，插件行没有激活。核对 DSH 0.4 安装自带的升级指南后确认：

- 实际阻塞点是**版本声明过期**：1.5.1 的 Host、Client 代码没有使用 0.4 中已移除或改名的 Agent 工厂、timer 服务、Workspace、会话搜索等接口。
- 另有一项 0.4-alpha.1 的关联服务键迁移适用于本插件：Cordis 的 `remote.speech` 应写为 `remote:speech`（`ctx.remote.speech` / `scope.remote.speech` 属性访问写法保持不变）。

因此 1.5.2 是**兼容性更新**：更新版本声明，并顺手把客户端语音服务的注入键迁移到 0.4 的冒号写法。点阵、心跳重试、电量和语音业务流程均未改动。

## 二、改动位置与代码

### 1. `package.json`

| 字段 | 改前 | 改后 |
| --- | --- | --- |
| `version` | `1.5.1` | `1.5.2` |
| `engines.dsh` | `^0.3.0-rc.4` | `^0.4.0-rc.1` |

`engines.dsh` 使用当前运行版本 `0.4.0-rc.1` 作为精确下界，DSH 的安装/激活检查会按这个 SemVer 范围接受当前 0.4 系列。没有申请或使用版本豁免。

### 2. `client.js`（插件客户端入口）

改动位置：文件末尾 `apply(ctx)` 中官方语音服务的嵌套注入（约 2298–2305 行）。

改前：

```js
ctx.inject(['remote.speech'], scope => {
  const speech = scope.remote && scope.remote.speech
    ? scope.remote.speech
    : (typeof scope.get === 'function' ? scope.get('remote.speech') : undefined);
```

改后：

```js
ctx.inject(['remote:speech'], scope => {
  const speech = scope.remote && scope.remote.speech
    ? scope.remote.speech
    : (typeof scope.get === 'function' ? scope.get('remote:speech') : undefined);
```

说明：

- 只替换 Cordis 关联服务**键名**中的 `.` 为 `:`；`scope.remote.speech` 的 JavaScript 属性访问保持原样。
- 同步修改了相邻注释。
- 本插件其余注入键 `slots`、`remote`、`locale` 以及 Host 的 `agents`、`webServer` 都不是关联服务键，保持不变。
- `settings.section`、`settings.section.icon`、`conversation.composer.dock` 是 Slot 名称，不是 Cordis 服务键，保持不变。

### 3. 文档与测试

- `README.md`：更新安装包文件名、DSH 版本要求（`^0.4.0-rc.1`）和组件说明；补充 1.5.2 变更记录。旧版说明中 DSH 0.3 的历史验证记录保留为历史记录。
- 新增 `tests/compatibility.test.mjs`（2 项测试）：
  - 断言 `package.json` 的版本为 `1.5.2`，`engines.dsh` 为 `^0.4.0-rc.1`；
  - 断言客户端使用 `ctx.inject(['remote:speech'])` 和 `scope.get('remote:speech')`，且代码中不再存在带引号的旧键名 `'remote.speech'`。

### 4. 未改动的文件与功能区

- `index.js`（Host 入口）、`lib/atk-yogo-screen.js`、`lib/screen-controller.js`、`lib/animations.js`、`lib/settings.js`、`cordis.patch.yml`、`locale/*.json`、`vendor/` 均未修改。
- 点阵 6×6 动画、CMD 16 心跳重试、CMD 48 电量读取与 3 秒轮询、按住说话、自动发送草稿等功能保持 1.5.1 的行为。

## 三、技术路线

1. **确认阻塞**：读取运行版本（Host `Runtime.getVersion` → `0.4.0-rc.1`）与 `plugin_manager` 的 bundle 结果：`dsh-atk-yogo-75-pro@1.5.1` 报 `incompatible-version`，要求 `{"engines.dsh":"^0.3.0-rc.4"}`。
2. **按 DSH 升级指南判定影响面**：读取安装目录 `docs/upgrade-guide/README.md` 及从 `v0.3.0-rc.4` 到 `v0.4.0-alpha.3` 的变更索引，逐项对照插件实际接口。大部分条目与插件无关；与本插件相关的只有 `v0.4.0-alpha.1/cordis-associate-colon`，而 `cordis-event-options` 也不适用（本插件 `ctx.on()` 均无布尔第三参数）。
3. **修正过期声明**：按 `dsh-version.md` 的规则用运行版本 `0.4.0-rc.1` 作为下界，把 `engines.dsh` 改为 `^0.4.0-rc.1`；这使 DSH 0.4 的兼容检查直接通过，不需要风险豁免。
4. **迁移关联服务键**：把客户端嵌套注入键 `remote.speech` 改为 `remote:speech`；保留属性访问 `scope.remote.speech`，避免触发 0.4 仍在提供但后续会移除的旧 `.` 兼容层。
5. **测试与打包**：运行全部测试（27 项通过），生成 `dsh-atk-yogo-75-pro-1.5.2.tgz`，通过 `plugin_manager install_bundle` 安装到当前 profile。
6. **验证**：通过 `list_bundles`、`list_plugins`、Host HTTP 桥和 Client Slot 巡检确认实际运行。

## 四、验证结果

- 自动化测试：`tests/*.test.mjs` 共 **27 项全部通过**（原有 25 项 + 2 项兼容性测试）。
- 安装结果：`plugin_manager install_bundle` 返回 `application: "applied"`、`warnings: []`，版本由 `1.5.1` 升级到 `1.5.2`；依赖记录更新为 `file:D:/project/dsh-atk-yogo-75-pro-1.5.2.tgz`，lockfile integrity 与安装包一致。
- Bundle 状态：`dsh-atk-yogo-75-pro` 为 `installed: true`、`enabled: true`、`version: 1.5.2`，不再有 `incompatible-version` 错误，行 `atk-yogo-75-pro` 已生成。
- 插件行状态：`list_plugins` 显示 `include:atk-yogo-75-pro` 为 `enabled: true`、`fiberPhase: "active"`。
- Host 运行验证：`GET /api/atk-yogo-75-pro/state` 返回 HTTP 200；`screen.connected: true`、`screen.error: null`；2 秒内 `framesSent` 从 136 增至 160；电量读取为 100%，`battery.error: null`。`GET /api/atk-yogo-75-pro/settings` 返回 `editable: true`。
- Client 运行验证：`Slots.listSubTree("conversation.composer.dock")` 中 `atk-yogo-75-pro`（order 2）occupant 为 `active: true`；并核对 DSH 0.4 自带官方语音输入客户端同样使用 `ctx.inject(['remote:speech', ...])`，与插件的迁移写法一致。
- 兼容范围：`engines.dsh: ^0.4.0-rc.1`。仍在使用 DSH 0.3 的环境应继续使用 1.5.1；本次没有保留 0.3 兼容声明，因为客户端已改用 0.4 的关联服务键写法。

## 五、安装与使用提示

- 当前 profile 已安装并启用 1.5.2；如页面上的插件条/设置页没有立即更新，刷新一次 DSH 页面即可。
- 以后从旧版本升级时，如 Windows 上因正在运行的 `node-hid` 占用出现 `EPERM`，完全退出并重开 DSH 后再执行插件安装或更新。
