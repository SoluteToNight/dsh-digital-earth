# `@cveo/dsh-digital-earth` 后续改进 TODO

## 1. 「框选后提问」选区实体胶囊化（方案 B：DSH Slot 包装）

- **状态**：待实现
- **涉及模块**：`src/client/scene/selection-question.js`、`src/client/plugin.js`、`src/client/ui/`
- **背景问题**：
  - 当前 `selectionQuestionContext` 生成的 `[Digital Earth selected context]` JSON（含采样 `ring`、`image_selection`、`boundary_height_m` 等）直接作为纯文本拼入用户消息正文，在对话流中观感冗余、占篇幅。
  - DSH 宿主持久化附件协议 `AdmittedPromptContentPart` 仅原生支持 `'text' | 'image' | 'file'` 三种内容块，不支持第三方自定义原生 `'selection'` 附件类型。
- **实现方案（不改动 DSH 宿主，纯插件 Slot 组合）**：
  - [ ] **输入栏草稿态胶囊**：在 `conversation.input.attachments`（或 `conversation.composer.dock`）注册选区附件条；将「框选后提问」由“直接拼文本发送”升级为“向当前会话输入框挂载选区实体胶囊”（显示形状、估算面积、高程区间、截图缩略及取消按钮 `×`）。
  - [ ] **消息提交解耦**：通过 `ui-conversation` 提供的 `useInput` / `inputActions` 在提交时注入精简引用标记或后台可查的短 ID（如结合已有的 `get_selection` / 会话选区缓存），减少模型可见文本中的长数组噪声；截图继续走宿主原生 `image` 附件通路。
  - [ ] **用户气泡行内实体胶囊渲染**：注册 `conversation.user.text.node`（`keyed, inline: true`）或 `conversation.chat.user.before`（`chain`），识别消息中的选区实体标记 / `[Digital Earth selected context]`，将长 JSON 折叠隐藏，并渲染为接近 DSH 原生文件胶囊的紧凑卡片。
  - [ ] **交互回跳联动**：点击消息气泡中的选区胶囊时，支持展开查看原始元信息（`approximate` / `complete` / `height_reference`），或在已打开的地球视图中飞往并高亮该选区范围。
  - [ ] **（可选）拖拽挂载**：接入 `ui-file-drag`（`ctx.fileDrag`），支持将面板内的选区或叠加矢量直接拖入对话输入框形成实体胶囊。
- **工程边界**：
  - 仅依赖公开 Slot 契约与标准注入 props，不导入其他插件源码。
  - 保留 `approximate: true` 与非精确建筑轮廓声明，避免交互胶囊误导用户或模型对几何精度的判断。


## 2. 新开 3D Tiles 后自动取景

- **主干状态**：待讨论。分支已验证居中俯视的相机方案。
- **复现**：在新会话打开有效配准的 3D Tiles。加载回执可在自动飞行完成前返回，此时相机仍可能停在全局视角。Agent 随后猜测经纬度和俯仰角，容易让图层落到画面边缘，再通过重复截图调整。
- [ ] **首次取景**：用图层世界坐标包围球设置居中俯视总览，让视口按长宽比留出边距。恢复历史会话时沿用已保存的相机；无有效地理配准时保留相机并提示。
- [ ] **工具回执**：建议为 `earth_scene load` 返回取景状态和取景后的相机。将相机就位与瓦片渲染状态分开表达，后台或隐藏面板仍能及时返回。
- [ ] **截图验收**：前台首次加载后，确认第一张截图就能看见目标图层；慢网络或后台页面给出可辨认的未就绪状态。覆盖宽窄视口、恢复历史视角、缺少地理配准及扩展调用。
- **上下游兼容**：Cordis 扩展可透传同一取景状态。旧版本回执缺少该字段时，扩展可沿用原先显式定位；收到已取景回执时保留地球的总览。


## 3. 主干对外扩展的 Cordis 兼容契约

- **主干状态**：待讨论。以下是 `feat/extension-seam` 分支已经使用的扩展契约。
- **Host** 在插件生命周期内通过 `ctx.provide('digitalEarth', …)` 注册服务。扩展通过 `ctx.inject(['digitalEarth'], …)` 获取 `runCommand(sessionId, action, args, opts)` 和 `getSelection(sessionId, opts)`。加载沿用现有会话桥、权限校验和目录授权，回执可附带 `framing`。
- **Client** 通过 `ctx.provide('digitalEarthClient', …)` 注册面板扩展服务。扩展在 `ctx.inject(['digitalEarthClient'], …)` 回调取得服务，用它注册工具区和覆盖层，并在注入作用域释放时解除绑定。根 `ctx.get()` 的可见性可以因宿主作用域而异。
- **兼容验收**：无扩展服务时基础地球可用；扩展后加载时可注册席位，卸载时释放席位和服务引用；旧加载回执仍可走原定位路径；新回执确认已取景后保留默认总览。公共服务保持业务无关。


## 4. [BUG] 修复打开新场景后相机坐标系未释放导致中键失效、左键异常

- **状态**：已修复代码并补全单测（待真机实测交互）
- **涉及模块**：`src/client/scene/frame.js`、`src/client/viewer/ViewerSurface.js`、`src/client/scene/command-bridge.js`、`src/client/scene/camera-pose.js`、`src/client/scene/initial-scene.js`、`src/client/ui/selection-overlay.js`、`test/v152-availability.test.mjs`、`test/v16-command-bridge.test.mjs`
- **现象与根因**：
  - 首次加载带地理配准的新 3D Tiles 时，`loadTileset`（`src/client/viewer/ViewerSurface.js`）调用 `frameLoadedTileset`（`src/client/scene/frame.js`），内部执行 `camera.viewBoundingSphere(target, new Cesium.HeadingPitchRange(0, -Math.PI / 2, 0))` 后**未调用 `camera.lookAtTransform(Cesium.Matrix4.IDENTITY)` 释放变换**，导致 `viewer.camera.transform` 持续锁定在该图层包围球中心的局部 ENU 坐标系上。
  - 在 Cesium `ScreenSpaceCameraController` 中，只要 `!Matrix4.equals(camera.transform, Matrix4.IDENTITY)`：
    1. `tilt3D`（中键拖拽俯仰及 `Ctrl+左/右拖拽`）在入口直接 `return`，表现为**中键完全无效**；
    2. `spin3D` 绕过常规地表拖拽逻辑（且 `_globe` 被置空），在局部坐标系下围绕目标中心旋转轨道，从 `-Math.PI / 2` 正俯视切入时表现为**左键拖动变为局部平移/移动视角**；
    3. `zoom3D`（右键拖拽/滚轮缩放）不受拦截，因此**右键缩放仍正常**；
    4. `earth_scene fly`（`src/client/scene/command-bridge.js`）与 `resetView`（`src/client/viewer/ViewerSurface.js`）调用 `viewer.camera.flyTo` 时未传 `endTransform: Cesium.Matrix4.IDENTITY`，也无法解除该锁定，影响后续飞行定位。
  - **重启视图后恢复的原因**：重启面板会重建 `Cesium.Viewer`（`camera.transform` 初始为 `Matrix4.IDENTITY`），且 `restoreSceneSnapshot` 先用 `camera.setView` 恢复视角，再以 `{ fly: false }` 调用 `loadTileset` 重载图层，跳过 `frameLoadedTileset` / `viewBoundingSphere`，因而不再触发局部坐标系锁定。
- **修复与验收**：
  - [x] **释放相机变换**：在 `frameLoadedTileset` 调用 `camera.viewBoundingSphere(...)` 后立即执行 `camera.lookAtTransform(Cesium.Matrix4.IDENTITY)`（对齐 `src/client/scene/camera-pose.js` 的成对释放写法）。
  - [x] **飞行与设视角兜底解绑（已对齐 `v1.6.4`）**：在 `command-bridge.js`（`fly`）、`ViewerSurface.js`（`resetView`、`restoreSceneSnapshot`）、`frame.js`（`frameAllLayers`、`flyToCartographic`）、`selection-overlay.js`（`flyNear`）、`camera-pose.js`（`applyCameraPoseInstant`）与 `initial-scene.js` 调用 `flyTo` / `flyToBoundingSphere` / `setView` 时统一解绑/指定 `Cesium.Matrix4.IDENTITY`，避免残留局部锁干扰世界坐标交互。
  - [x] **单元测试回归**：在 `test/v152-availability.test.mjs` 与 `test/v16-command-bridge.test.mjs` 断言 `frameLoadedTileset` 释放后 `camera.transform` 恢复 `Matrix4.IDENTITY`。
  - [ ] **真机交互验收**：真机加载新 3D Tiles 后实测左键拖拽、中键俯仰、右键缩放及 `earth_scene fly` 均立即正常。
