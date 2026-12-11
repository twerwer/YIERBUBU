<div align="center">
  <img src="src-tauri/icons/icon.png" alt="YIERBUBU 一二和布布" width="88" height="88" />
  <h1>YIERBUBU · 一二和布布</h1>
  <p>
    <strong>轻量透明置顶的「一二和布布」桌面敲键盘宠物</strong><br />
    <sub>Rust + Tauri v2 + TypeScript Canvas 2D 打造 · 双角色交接换班 · 3D 透视按键投影 · 揉头爆汗互动 · 9 种生态待机彩蛋</sub>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Version-v0.1.0-f28ba6?style=flat-square" alt="Version v0.1.0" />
    <img src="https://img.shields.io/badge/Tauri-v2%20%2B%20Rust-c98660?style=flat-square&logo=tauri&logoColor=fff" alt="Tauri v2 + Rust" />
    <img src="https://img.shields.io/badge/Frontend-TypeScript%20%2B%20Canvas%202D-583a2e?style=flat-square&logo=typescript&logoColor=fff" alt="TypeScript + Canvas 2D" />
    <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows%2010%2F11%20%7C%20Ubuntu%20Xorg%20%7C%20Web%20%E9%A2%84%E8%A7%88-818cf8?style=flat-square" alt="Platform macOS, Windows, Ubuntu Xorg & Web" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
  </p>

  <p>
    <a href="#demos"><strong>🎬 实机动态演示</strong></a> &nbsp;·&nbsp;
    <a href="#features"><strong>✨ 特色动画与彩蛋</strong></a> &nbsp;·&nbsp;
    <a href="#interactions"><strong>🎮 交互与待机机制</strong></a> &nbsp;·&nbsp;
    <a href="#settings"><strong>⚙️ 设置与系统托盘</strong></a> &nbsp;·&nbsp;
    <a href="#quickstart"><strong>🛠️ 运行与打包安装</strong></a>
  </p>
</div>

<br />

## 本 Fork 新增人物动画

### 伙伴提醒回应与本机外观（开发版）

喝水、吃饭和下班提醒支持回复「喝过了／吃过了／收工啦」或「等会儿」。发送方能看到回应气泡；完成回应后角色会在当前动作结束后挥手，离开或休息状态不强制切回工作。新功能需要双方客户端与配对服务一起更新，旧版本仍显示「知道了」。提醒五分钟内可回应一次，断开连接或解除配对后失效，回应不保存为聊天历史。

桌面版「设置 → 外观 → 键盘与桌面」、网页主预览底部提供角色原色、薄荷绿、薰衣草紫、奶咖色，以及小盆栽、星星摆件；可一键恢复原色与空桌面。设置只保存在本机，同步应用到本机自己和伙伴的键盘，不向对方发送外观数据。离开状态保留空椅子、键盘和鼠标，只隐藏人物。

验证：`npm run test:appearance`、`npm run test:pair`、`npm run build`。本节为源码开发功能，需重新打包客户端并部署配对服务后才会进入安装版。

### 动作预览工具

猜拳动作采用三拍蓄力、亮拳回弹、短暂停留与自然收手；三种选项在蓄力时绘制同样的拳头，文字结果等手势完全展开后再显示。双方按同一服务端时间采样，赢家抬爪庆祝，输家轻轻低头，平局歪头回应。预览工具「双人游戏」分组可单独检查三个手势和三种胜负反应，支持慢放、逐帧及双角色对比。验证：`npm run test:animations`。

运行 `npm run dev` 后打开 `http://127.0.0.1:1420/preview.html`，或点击主预览页「打开动作预览工具」。
支持动作选择、一二／布布并排对比、暂停、0.25×／0.5× 慢放、上一帧／下一帧、毫秒时间轴和 PNG 导出。
「从当前帧收回」测试动作被打断时的过渡；「返回完整动作」恢复正常时间轴。独占角色的动作会明确提示，不会替换成另一角色。
工具复用桌宠的姿态采样与绘制函数，不启动键鼠监听、提醒或统计；切到后台会暂停播放。当前作为开发工具通过 Vite 提供，不打入安装包。
播放控制验证：`npm run test:preview`。

### 喝水与下班提醒

桌面版右键「设置」顶部、网页预览底部提供「喝水与下班提醒」面板。
喝水提醒默认每运行 30 分钟一次，可设为 1–180 分钟；点击「喝过了」重新计时。
下班提醒默认每天 18:00，按电脑本地时间每天一次，不区分节假日；到点隐藏时等重新显示再提示。
两类提醒采用独立气泡，不受碎碎念开关影响，支持分别关闭及测试。程序关闭时不会提醒，也不会补发关闭期间错过的下班提醒。
休眠恢复、提醒去重和参数校验：`npm run test:companion`。

### 闲时自动轮播

### 碎碎念气泡

一二、布布各有闲时、靠近、揉头、互动和深夜台词，全部本地运行，不调用聊天服务。
气泡约 5 秒消失，自动发言至少间隔 20 秒；闲时约 60–90 秒一句，避开最近台词。
网页可用「说句话」预览，或取消勾选「碎碎念」；桌面版从右键「互动 → 做点啥 → 开启／关闭碎碎念」切换。
开关保存在本机，隐藏或切换人物时清除当前气泡。验证：`npm run test:chatter`。

### 待机规则

默认坐姿也会轻轻呼吸、自然眨眼（偶尔连眨）、左右张望、歪头和轻点头。
鼠标进入人物画面时会先转动视线，头部稍后轻转；靠近头部停留约 0.65 秒后点头回应一次，离开后平滑回正。
同一次停留不会重复点头，揉头、键鼠操作与大动作优先。贴纸仅作为闲时回忆：人物托腮，头顶云朵形想象气泡播放动画，所有人物共享素材池。
小动作在停下键鼠后逐渐出现，身体和手臂共用坐姿变换；大动作、揉头和输入操作优先。
隐藏窗口或暂停键鼠响应时停止小动作定时器。小动作采样与幅度检查：`npm run test:life`。

- 无键鼠操作 10–15 秒后自动播放小动作或托腮回忆，包含摸鱼、打哈欠、喝水等；贴纸不再出现在互动菜单中。
- 每段动作结束后随机休息 10–15 秒，尽量避开最近两次动作；键鼠活动会重新开始等待。
- 摸鱼已进入默认短动作池，不必等满 2 分钟；播放后同样等待 10–15 秒再继续。
- 深夜 23:00–05:00 闲置满 2 分钟、其他时间满 8 分钟后进入睡眠。
- 自动动作遇到键鼠输入平滑收回；手动点播完整播放。窗口隐藏时停止刷新。
- 调度验证：`npm run test:idle`。

一二和布布均新增 **挥手打招呼、双手比心、开心摇摆** 三组矢量动画。
桌面版从 **右键 → 互动 → 做点啥** 点播，也会低权重参与原有的随机短待机。
手动点播会完整播放；随机待机遇到键鼠输入时平滑收回，角色切换与隐藏沿用原来的处理。
运行 `npm run dev` 后可用网页下方的「人物动作」按钮逐个预览，桌面悬浮窗不会显示这些按钮。
动作时序与中断回归检查：`npm run test:animations`。


Ubuntu 22.04 / 24.04 移植已加入 Linux 输入监听、托盘菜单和 `.deb` 打包配置，仍待 Ubuntu 实机验收。发布包以 **Ubuntu 22.04 amd64** 为构建基线，CI 会检查同一安装包在 22.04 / 24.04 上的安装和动态库依赖。完整键鼠同步以 **Ubuntu on Xorg（X11）** 会话为目标；Wayland 下仅响应桌宠窗口内的键鼠，窗口置顶和位置恢复可能受限。安装、构建和验收步骤见 [Ubuntu 22.04 指南](docs/ubuntu-22.04.md)和[完整 Ubuntu 指南](docs/ubuntu-24.04.md)。

<a id="demos"></a>

## 🎬 实机动态演示

<table>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/hero-yier-typing.webp" alt="一二实时敲键、粉光透视按键投影、连击爆汗与揉头互动演示" width="100%" />
      <br />
      <strong>🐼 一二 · 实时敲键 × 粉光投影 × 爆汗 &amp; 揉头</strong>
      <br />
      <sub>全局键鼠实时同步 · 连续速打 3 秒触发努力爆汗 · 左键按头软弹揉头</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/hero-character-switch.webp" alt="一二与布布双角色 4.7 秒专属交接换班及布布白光按键投影演示" width="100%" />
      <br />
      <strong>🔄 一二 ↔ 布布 · 4.7s 专属交接换班动画</strong>
      <br />
      <sub>跳下转椅跑动击掌交接 · 一二粉白键帽粉光 / 布布经典灰键帽白光</sub>
    </td>
  </tr>
</table>

---

<a id="features"></a>

## ✨ 核心特性与动态彩蛋

<table>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-entrance-exit.webp" alt="开机从键盘后粗现出场与托盘退出一脚蹬桌下班动画演示" width="100%" />
      <br />
      <strong>✨ 开机「粗现」出场 × 🚪 托盘「蹬桌下班」退场</strong>
      <br />
      <sub>启动时从键盘后探头粗现就座 · 托盘退出时皱眉一脚蹬飞键盘，手写「下班」潇洒离场</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-idle-fishing-phone.webp" alt="长待机自动轮换：一二转椅摸鱼与布布左右放风偷偷玩手机演示" width="100%" />
      <br />
      <strong>🐟 长待机轮换：转椅摸鱼 × 📱 偷偷玩手机</strong>
      <br />
      <sub>无操作满 2 分钟自动轮换：滑离工位翘脚拍大鱼「摸鱼中…」，或左右放风偷偷低头刷手机</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-idle-drinks.webp" alt="短待机随机小憩：一二喝热茶与布布吸珍珠奶茶演示" width="100%" />
      <br />
      <strong>☕ 短待机小憩：喝热茶 × 🧋 吸珍珠奶茶</strong>
      <br />
      <sub>闲置 25–45 秒随机触发：端起热茶吹气啜饮露笑颜，或举起珍珠奶茶猛吸「滋~」</sub>
    </td>
    <td align="center" width="50%" valign="top">
      <img src="docs/demos/demo-sleep-settings.webp" alt="深夜或深度挂机趴桌打瞌睡惊醒以及独立设置窗与系统托盘预览" width="100%" />
      <br />
      <strong>💤 深夜趴睡惊醒 × ⚙️ 独立设置窗 &amp; 托盘控制</strong>
      <br />
      <sub>深夜或久坐不动自动趴桌飘 Zzz，键鼠一动立即惊醒回工位；从桌宠右键菜单进入设置</sub>
    </td>
  </tr>
</table>

- **🐼🐻 一二 & 布布双角色 + 交接换班**：依据标准三视图精细绘制，两只角色拥有专属配色键帽、小鼠与办公转椅；切换角色时完整播放 4.7 秒跳椅击掌换班动画。
- **⌨️ 全局键鼠同步 + 视线追踪 + 疾速爆汗**：即使焦点在其他应用，桌宠依然实时跟敲按键、滑动鼠标并随键位方向转动视线；连续快速敲击超过 3 秒还会努力冒汗。
- **✨ 3D 透视按键投影（默认关闭）**：开启后敲击键帽会沿原透视向上放大并伴随立体光柱淡出——**一二**为键帽同款粉光，**布布**为清爽白光。
- **🫶 治愈揉头、捏脸 & 自由拖拽**：左键按住头顶移动即可揉头（脑袋随方向软弹摇摆并眯眼享受），按住左侧脸颊可触发对方伸爪捏脸互动，拖动身体或键盘自由摆放窗口位置，轻点键帽也能直接敲键。
- **🐟 9 种生态待机彩蛋 + 右键互动动作 + 仪式感出入场**：自动待机覆盖喝热茶、喝珍珠奶茶、伸懒腰、吹口哨、一二补妆、布布抠鼻屎、转椅摸鱼、放风玩手机、深夜趴桌打瞌睡；右键「互动」菜单可随时点播吃泡面、吃鸡腿、喝热茶、喝珍珠奶茶、伸懒腰、吹口哨、一二补妆或布布抠鼻屎，另有开机「粗现」与退出「蹬桌下班」专属演出。
- **🪶 轻量原生体验**：透明无边框、不占任务栏、多屏位置记忆、防越界缩放，不受系统「动画效果 / 减少动态效果」开关限制。

---

<a id="interactions"></a>

## 🎮 交互操作与生态待机机制

### 桌面交互一览

| 操作方式 | 触发效果 |
| --- | --- |
| **左键按住头顶拖动** | 揉一二 / 布布的头，脑袋随拖动方向软弹摇摆 |
| **左键按住左侧脸颊拖动** | 捏一二 / 布布的脸，脸颊随鼠标拖动方向与距离拉扯，松手后软弹回正 |
| **左键拖动身体或键盘** | 自由移动透明桌宠窗口，自动记住跨屏位置 |
| **轻点桌宠键帽** | 直接触发对应键帽敲击与按键投影 |
| **全局敲键盘 / 移鼠标 / 滚轮** | 后台应用正常接收输入，桌宠实时同步敲键、握鼠与唤醒待机 |
| **右键点击角色（Windows / macOS / Linux）** | 打开快捷菜单，可进入设置、让一二 / 布布交班、触发互动动作（吃点啥 / 喝点啥 / 做点啥，播放期间不被键鼠打断）、隐藏桌宠、暂停键鼠响应、开启鼠标穿透或退出 |
| **右键点击 macOS 程序坞中的桌宠图标** | 打开设置、显示已隐藏的桌宠、关闭鼠标穿透或重置位置 |
| **桌宠已隐藏或开启穿透时点按 macOS 程序坞图标** | 重新显示桌宠并恢复鼠标点击 |
| **右键点击 Windows 托盘图标 / 点击 macOS 菜单栏或 Linux 托盘图标** | 呼出托盘快捷菜单（设置、显示/隐藏、暂停、穿透、重置、退出） |

> macOS 开启「在全屏应用上方显示」后，程序坞图标会隐藏，以上程序坞操作请改用菜单栏图标。

### 生态待机时间轴

| 待机阶段 | 触发条件 | 演出动作 |
| --- | --- | --- |
| **短待机小憩** | 闲置 10–15 秒开始；动作间随机休息 10–15 秒 | 自动轮换摸鱼、打哈欠、喝水、挥手、比心、摇摆、喝茶、奶茶、伸懒腰、吹口哨和已加载贴纸；尽量避开最近两个动作。补妆仅一二、抠鼻屎仅布布可触发 |
| **摸鱼小憩** | 与其他默认动作一起随机播放 | 每段摸鱼约十秒，结束后间隔 10–15 秒；键鼠输入可打断 |
| **深夜 / 深度打盹** | 深夜 `23:00–05:00` 满 2 分钟，或任意时段满 8 分钟 | 进入 **💤 趴桌打瞌睡**（飘 Zzz），任意键鼠输入即刻惊醒回工位 |

---

<a id="settings"></a>

## ⚙️ 独立设置与系统托盘

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>🎛️ 独立设置窗口（右键角色后选择「设置…」）</strong>
      <ul>
        <li><strong>角色切换</strong>：在「一二」与「布布」间实时交接切换</li>
        <li><strong>无级缩放</strong>：<code>25%</code> – <code>150%</code> 实时调整窗口尺寸，自动夹紧防止越出屏幕</li>
        <li><strong>始终置顶</strong>：一键开关窗口置顶层级</li>
        <li><strong>在全屏应用上方显示</strong>（仅 macOS，默认关闭）：其他应用进入全屏时桌宠仍然可见；受系统限制，开启后会隐藏程序坞图标与 ⌘Tab 入口</li>
        <li><strong>按键投影</strong>：一键开关立体光柱与浮起键帽投影（默认关闭）</li>
        <li><strong>键鼠方向</strong>：默认「正向」，选择「反向」可将键盘和鼠标转向一二或布布</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <strong>📌 系统托盘 / macOS 菜单栏菜单（一二头像）</strong>
      <ul>
        <li><strong>设置</strong>：快速唤起独立设置窗口</li>
        <li><strong>隐藏 / 显示桌宠</strong>：随时收起或恢复桌宠画面</li>
        <li><strong>暂停 / 恢复键鼠响应</strong>：临时停止监听键鼠动作</li>
        <li><strong>开启 / 关闭鼠标穿透</strong>：穿透点击下方窗口，办公游戏零遮挡</li>
        <li><strong>重置位置 / 退出</strong>：一键归位主屏右下角，或播放「蹬桌下班」动画后退出</li>
      </ul>
    </td>
  </tr>
</table>

> [!NOTE]
> **本地隐私与配置持久化**：其他窗口获得焦点时，所有键盘与鼠标输入仍由前台应用正常接收，桌宠仅在本机内存中使用动作事件驱动画面动画，不记录也不上传任何输入内容。所有偏好设置与窗口坐标自动保存在 Windows `%APPDATA%\local.yierbubu.app\desktop.json` 或 macOS `~/Library/Application Support/local.yierbubu.desktop/desktop.json`，或 Linux `~/.config/local.yierbubu.app/desktop.json`。

---

<a id="quickstart"></a>

## 🛠️ 本地运行与打包安装

前置环境：**Node.js 18+**、**Rust (`cargo`)**（仅桌面端构建需要；纯浏览器预览只需 Node.js）。

Ubuntu 22.04 / 24.04 推荐 Node.js 22，并需先安装 WebKitGTK 4.1 等系统依赖；22.04 请启用 Universe 软件源并更新软件包索引。完整命令见 [Ubuntu 指南](docs/ubuntu-24.04.md)。

```bash
# 1. 安装依赖
npm install

# 2. 启动桌面透明桌宠（Tauri v2 开发模式，默认占用 1420 端口）
npm run tauri:dev

# 或：仅在浏览器中快速预览（与桌面开发模式共用 1420 端口）
npm run dev
```

### 打包 macOS 应用与 DMG 安装镜像

在 macOS 上执行：

```bash
npm run tauri:build
```

构建完成后，会在以下路径生成 macOS 应用包与 DMG 安装镜像：

```text
src-tauri/target/release/bundle/macos/YIERBUBU.app
src-tauri/target/release/bundle/dmg/YIERBUBU_<版本>_<架构>.dmg
```

其中 `<架构>` 在 Apple Silicon 上为 `aarch64`，在 Intel Mac 上为 `x64`。

- 将 `YIERBUBU.app` 拖入「应用程序」文件夹即可使用。
- 首次开启后台全局键鼠同步时，请从菜单栏或右键桌宠打开「设置…」，在「全局键鼠同步」中点击「请求授权」，并在系统设置的 **隐私与安全性 → 输入监控** 中允许 `YIERBUBU`（如系统提示请重新打开应用）。
- 本地构建使用临时（ad-hoc）签名且未经 Apple 公证，适合在本机使用；直接分发给其他 Mac 会被 Gatekeeper 拦截。
- 临时签名下，每次重新构建或升级后「输入监控」授权都会失效：请在系统设置中移除旧的 `YIERBUBU` 条目后重新授权，或执行 `tccutil reset ListenEvent local.yierbubu.desktop`。

### 打包 Windows 标准安装程序

```bash
npm run tauri:build
```

构建完成后，会在以下路径生成标准 **NSIS 安装包**：

```text
src-tauri/target/release/bundle/nsis/YIERBUBU_<版本>_x64-setup.exe
```

<details>
<summary>📦 <b>安装、卸载与跨版本覆盖升级说明</b></summary>

<br />

- 安装包会将程序安装至独立目录，自动创建快捷方式，并在 Windows「已安装的应用」中注册标准卸载项。
- 后续版本升级只需更新版本号并重新执行 `npm run tauri:build`，直接运行新版安装程序即可**覆盖升级并完整保留用户配置**（`%APPDATA%\local.yierbubu.app\desktop.json`）。
- 如需校验前端 TypeScript 与 Vite 产物，可单独执行 `npm run build`。

</details>

### 打包 Ubuntu 22.04 / 24.04 安装包

需要兼容两个版本时，在 Ubuntu 22.04 中执行；在 24.04 上构建的包不保证能在 22.04 运行。Windows 生成的 `.exe` 不能用于 Ubuntu。

```bash
npm ci
npm run tauri:build -- --bundles deb -- --locked
sudo apt install ./src-tauri/target/release/bundle/deb/*.deb
```

安装后从应用列表启动 **YIERBUBU**，或执行 `yierbubu`。Linux 配置默认保存在 `~/.config/local.yierbubu.app/desktop.json`（可由 `XDG_CONFIG_HOME` 改变）。Ubuntu 构建工作流会在 22.04 上运行输入解码测试、Xvfb 原始按键事件测试并生成 `.deb`，随后分别在 22.04 / 24.04 上安装该包并检查动态库。两个版本的检查通过后，标签构建才会发布安装包；该流程需推送到 GitHub 后运行。

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源。

## 双人陪伴测试版

运行 `npm run pair:server` 后打开 [双人测试页](http://127.0.0.1:1420/duo.html)。支持邀请码申请并确认配对、在线状态、粗粒度打字／鼠标状态、动作同步、点击对方人物摸头／戳脸／比心、免打扰和断线重连。桌面设置中有“双人陪伴测试”入口；开发前端新增独立页面，无需打包。

本机服务默认不向公网监听。部署方式与当前限制见 [server/README.md](server/README.md)。

聊天消息提醒：不在前台阅读聊天时，伙伴旁会持续显示“新消息”和未读数，房间聊天入口也有数量标记；桌面版同时更新托盘提示并请求系统任务栏／Dock 提醒，不自动打开聊天或抢焦点。打开并聚焦当前聊天后清除未读。自己的消息回执、重复消息不会增加计数。未读数随本机聊天记录保留，重启恢复绑定后仍可查看。

手动检查提醒：配对后关闭聊天，让伙伴发消息，确认“新消息”按钮出现；点击后确认记录可见、未读清零；保持聊天在前台继续收消息，应不产生未读；切到其他窗口再收消息，应再次提示。系统任务栏／Dock 的实际提醒效果需在对应系统检查。

macOS 全屏显示开关的原生窗口更新统一在主线程执行，拒绝的窗口设置会返回错误并回滚，不将 Objective-C 异常传播到 Rust。关闭开关恢复开启前的窗口属性。启动恢复该选项失败时，会自动关闭选项并保留程序可启动。原生回归检查见 `.github/workflows/macos-window-check.yml`；仍需在实际 Mac 上检查其他应用全屏、退出全屏和双人陪伴的显示效果。

0.2.3 修正了原生键盘事件被 WebView 焦点状态误过滤的问题：原生和网页按键采用同一按键身份，避免重复动画，后台输入不再依赖 `document.hasFocus()`。Mac「更多 → 全局键鼠同步」新增事件接收计数和安全输入检测；只统计事件数量，不保存具体按键或输入内容。排查时先关闭桌宠设置，在备忘录等普通文本框打字，再回设置点「刷新输入检测」：键盘计数仍为 0 说明需要排查系统监听／权限；收到键盘事件后仍无动作则需要继续检查动画或暂停状态。安全输入启用时系统会限制全局键盘事件，本程序只提示该状态，不绕过系统限制。
