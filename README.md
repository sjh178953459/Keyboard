# KINETIC® K-01 — Editorial Keyboard Landing Page

一个为虚构机械键盘 **K-01 SIGNATURE 75** 制作的高密度编辑风产品页。视觉方向是「华丽的时装杂志 × 机械键盘拆解图 × 桌面拼贴」，用大量错位字号、贴纸、胶带、描边数字和金属质感，把“杂乱”控制在一个有秩序的版式里。

## 运行

直接双击 `index.html` 即可。若想用本地服务器：

```bash
python -m http.server 4173
```

打开 <http://127.0.0.1:4173>。

## 页面亮点

- **Boot Sequence**：黑场加载动画，百分比计数器 + 裁切揭幕。
- **多色转场**：点击导航时，橙 / 酸绿 / 蓝三色面板错峰覆盖页面，再以裁切方式揭开目标区块。
- **3D 键盘**：用 CSS 3D 逐键构建 75% 配列键盘，键帽有独立侧壁、顶面高光、PBT 细纹、螺丝与阳极铝外壳，支持鼠标倾斜和按压反馈。
- **悬停拆解 / EXPLODED VIEW**：鼠标移入键盘会将键帽逐层抬升、向外散开，露出轴体、卫星轴、FR4 定位板和多层内部堆叠；同时出现层级图、零件编号和拆解标注。桌面端悬停自动拆解，移动端用 `EXPLODE / 拆解` 按钮固定视图。
- **真实按键合成器**：Web Audio 分层合成轴体敲击声——宽频噪声瞬态、高频 tick、低频腔体共鸣、中频定位板共振、卫星轴晃动、回弹声、房间混响，并按键位做立体声定位与随机音色变化。
- **自定配色**：BONE / NOIR / VOLT / CHROME 四种主题，切换时有闪白转场和键盘灯光变化；轴芯颜色会随 Linear / Tactile / Clicky 改变。
- **声音签名波形**：Canvas 实时绘制波形，按键或切轴时会增强振幅。
- **滚动叙事**：IntersectionObserver 分区揭示、数字滚动、跑马灯、描边大字和环形装饰。
- **高级交互**：磁吸按钮、自定义跟随光标、卡片随鼠标聚光、全屏移动端菜单、邮箱候补表单、页面滚动进度条。
- **响应式**：1440 / 1024 / 768 / 390 四档布局均已检查；移动端隐藏部分装饰并重排构建器。

## 文件

```
index.html          页面结构
styles.css          视觉、动画、响应式
app.js              键盘构建、合成器、交互、转场
assets/fonts/       本地化字体（Anton / Instrument Serif / Manrope / Space Mono）
preview-desktop.png 桌面端组装状态
preview-exploded.png 桌面端拆解状态
preview-mobile.png / preview-mobile-exploded.png  移动端预览
```

## 说明

- 所有键盘、开关、金属圆盘、声音波形均为 CSS / Canvas 绘制，无外部图片依赖。
- 字体已本地化，不依赖 Google Fonts。
- 表单、规格书下载、社媒链接为前端演示，不连接后端。
- 页面支持 `prefers-reduced-motion`：减少动效时会跳过加载动画并直接呈现内容。
