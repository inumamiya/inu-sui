// Matter.js aliases
const { Engine, Render, Runner, Bodies, Composite, Events, Common, Vertices } = Matter;

const WIDTH = 480, HEIGHT = 640, DEADLINE_Y = 150; 

const FRUITS = [
    { radius: 15, color: "#FF6347", score: 1 }, { radius: 22, color: "#FFA500", score: 3 },
    { radius: 30, color: "#9370DB", score: 6 }, { radius: 38, color: "#FFD700", score: 10 },
    { radius: 48, color: "#FF8C00", score: 15 }, { radius: 60, color: "#FF4500", score: 21 },
    { radius: 75, color: "#EEEE00", score: 28 }, { radius: 90, color: "#FFB6C1", score: 36 },
    { radius: 105, color: "#FFFF00", score: 45 }, { radius: 125, color: "#ADFF2F", score: 55 },
    { radius: 150, color: "#32CD32", score: 66 }, { radius: 180, color: "#00FF7F", score: 78 },
];

let engine, render, runner, gameContainer;
let currentFruitType = 0, nextFruitType = 0;
let isGameOver = false, score = 0, canDrop = true;
let highScore = localStorage.getItem('suika-high-score') || 0;
let shuffleCount = 3;
let fruitImages = [], dynamicHitboxes = {};
let cursorFruitElement;
let gameOverStartTime = null;
let isRightMouseDown = false;
let debugDropInterval = null;

// 音声設定
let bgm1 = new Audio('sound/bgm.mp3');
let bgm2 = new Audio('sound/bgm2.mp3');
let dropSound = new Audio('sound/drop.mp3');
let mergeSound = new Audio('sound/merge.mp3');
let bigSuccessSound = new Audio('sound/big_success.mp3');
let gameoverSound = new Audio('sound/gameover.mp3');
bgm1.loop = bgm2.loop = true;
let isBgmStarted = false, isBgm2Active = false;
let masterVolume = 0.5; // 初期音量50%

// すべての音声の音量を設定する関数
function setMasterVolume(volume) {
    masterVolume = volume;
    bgm1.volume = volume;
    bgm2.volume = volume;
    dropSound.volume = volume;
    mergeSound.volume = volume;
    bigSuccessSound.volume = volume;
    gameoverSound.volume = volume;

    // 音量アイコンの更新
    const icon = document.getElementById('volume-icon');
    if (icon) {
        if (volume === 0) {
            icon.textContent = '🔇';
        } else if (volume < 0.3) {
            icon.textContent = '🔈';
        } else if (volume < 0.7) {
            icon.textContent = '🔉';
        } else {
            icon.textContent = '🔊';
        }
    }
}

function startBgm() {
    if (isBgmStarted) return;
    bgm1.play().catch(e => console.log("BGM blocked"));
    isBgmStarted = true;
}

function init() {
    if (typeof decomp !== 'undefined') Common.setDecomp(decomp);
    // vertices.jsからデータを取得
    if (window.hitboxDataArray) dynamicHitboxes = window.hitboxDataArray;

    let loadedCount = 0;
    fruitImages = [];
    for (let i = 1; i <= 12; i++) {
        const img = new Image();
        img.onload = () => { if (++loadedCount === 12) startGame(); };
        img.onerror = () => { if (++loadedCount === 12) startGame(); };
        img.src = `./gazou/inu${i}.png?t=` + Date.now();
        fruitImages.push(img);
    }
}

function createFruitBody(x, y, type) {
    const r = FRUITS[type].radius;
    const data = dynamicHitboxes[type];
    
    let body;
    if (data && data.vertices) {
        // スケーリング (生データ座標 * 倍率)
        // vertices.js の max_r を基準にする
        const scale = r / data.max_r;
        const scaledVertices = data.vertices.map(v => ({ x: v.x * scale, y: v.y * scale }));
        
        // 物理エンジンの重心を計算
        const centre = Vertices.centre(scaledVertices);
        
        try {
            body = Bodies.fromVertices(x, y, [scaledVertices], {
                restitution: 0.3, label: 'fruit_' + type, render: { visible: false }
            });
            if (body) {
                // 【精密補正】ボディの重心座標を基準に、画像の左上位置をずらす量を保存
                body.renderOffset = { x: centre.x, y: centre.y };
                body.imgScale = scale;
                return body;
            }
        } catch (e) { console.error(e); }
    }

    // フォールバック: 円形判定
    body = Bodies.circle(x, y, r, { restitution: 0.3, label: 'fruit_' + type, render: { visible: false } });
    const scaleFactor = r / 256;
    body.imgScale = scaleFactor;
    body.renderOffset = { x: 256 * scaleFactor, y: 256 * scaleFactor };
    return body;
}

function checkInu12Bgm() {
    if (isGameOver) return;
    const bodies = Composite.allBodies(engine.world);
    const hasInu12 = bodies.some(body => body.label === 'fruit_11');

    if (hasInu12 && !isBgm2Active) {
        bgm1.pause();
        bgm2.currentTime = 0;
        bgm2.play().catch(e => console.log("BGM2 blocked"));
        isBgm2Active = true;
    } else if (!hasInu12 && isBgm2Active) {
        bgm2.pause();
        bgm1.play().catch(e => console.log("BGM1 blocked"));
        isBgm2Active = false;
    }
}

function startGame() {
    gameContainer = document.getElementById('game-container');
    engine = Engine.create();
    render = Render.create({
        element: gameContainer, engine: engine,
        options: { width: WIDTH, height: HEIGHT, wireframes: false, background: 'transparent' }
    });

    const ground = Bodies.rectangle(WIDTH/2, HEIGHT + 15, WIDTH, 50, { isStatic: true });
    const leftWall = Bodies.rectangle(-25, HEIGHT/2, 50, HEIGHT * 2, { isStatic: true });
    const rightWall = Bodies.rectangle(WIDTH + 25, HEIGHT/2, 50, HEIGHT * 2, { isStatic: true });
    Composite.add(engine.world, [ground, leftWall, rightWall]);

    Events.on(engine, 'collisionStart', (ev) => {
        ev.pairs.forEach(pair => {
            const a = pair.bodyA.parent, b = pair.bodyB.parent;
            if (a.label && b.label && a.label === b.label && a.label.startsWith('fruit_')) {
                const type = parseInt(a.label.split('_')[1]);
                if (!a.isMerged && !b.isMerged) {
                    a.isMerged = b.isMerged = true;
                    const newX = (a.position.x + b.position.x) / 2, newY = (a.position.y + b.position.y) / 2;
                    Composite.remove(engine.world, [a, b]);
                    
                    if (type === 11) {
                        // Inu12同士の合体: 消滅 + 200点
                        bigSuccessSound.currentTime = 0; bigSuccessSound.play();
                        score += 200;
                    } else {
                        // 通常の進化
                        mergeSound.currentTime = 0; mergeSound.play();
                        const nextBody = createFruitBody(newX, newY, type + 1);
                        Composite.add(engine.world, nextBody);
                        score += FRUITS[type+1].score;
                    }

                    document.getElementById('score').innerText = score;
                    if (score > highScore) {
                        highScore = score;
                        document.getElementById('high-score').innerText = highScore;
                        localStorage.setItem('suika-high-score', highScore);
                    }

                    // BGM切り替えチェック
                    setTimeout(checkInu12Bgm, 50);
                }
            }
        });
    });

    Events.on(engine, 'afterUpdate', checkGameOver);
    
    Events.on(render, 'afterRender', () => {
        const ctx = render.context;
        const bodies = Composite.allBodies(engine.world);
        
        // ガイド線
        if (canDrop && !isGameOver && cursorFruitElement && cursorFruitElement.style.left) {
            ctx.save(); ctx.beginPath(); ctx.setLineDash([5, 5]);
            const currentX = parseFloat(cursorFruitElement.style.left);
            ctx.moveTo(currentX, 110); ctx.lineTo(currentX, HEIGHT);
            ctx.strokeStyle = "rgba(255, 255, 255, 0.4)"; ctx.stroke(); ctx.restore();
        }

        bodies.forEach(body => {
            if (body.label && body.label.startsWith('fruit_')) {
                const type = parseInt(body.label.split('_')[1]);
                const img = fruitImages[type];
                
                // 1. ヒットボックスの描画
                ctx.save();
                ctx.fillStyle = FRUITS[type].color + "55"; ctx.strokeStyle = "white";
                body.parts.forEach(part => {
                    if (part === body && body.parts.length > 1) return;
                    ctx.beginPath();
                    const v = part.vertices;
                    if (v.length > 0) {
                        ctx.moveTo(v[0].x, v[0].y);
                        for (let j = 1; j < v.length; j++) ctx.lineTo(v[j].x, v[j].y);
                        ctx.closePath();
                        ctx.fill(); ctx.stroke();
                    }
                });
                ctx.restore();

                // 2. 画像の描画
                if (img && img.complete) {
                    ctx.save();
                    ctx.translate(body.position.x, body.position.y);
                    ctx.rotate(body.angle);
                    const s = body.imgScale || (FRUITS[type].radius / 256);
                    const off = body.renderOffset || { x: 256 * s, y: 256 * s };
                    ctx.drawImage(img, -off.x, -off.y, img.width * s, img.height * s);
                    ctx.restore();
                }
            }
        });
        ctx.beginPath(); ctx.moveTo(0, DEADLINE_Y); ctx.lineTo(WIDTH, DEADLINE_Y);
        ctx.strokeStyle = 'red'; ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);
    });

    Render.run(render);
    Runner.run(Runner.create(), engine);
    document.getElementById('high-score').innerText = highScore;
    currentFruitType = Math.floor(Math.random() * 5);
    nextFruitType = Math.floor(Math.random() * 5);
    initCursorFruit(); updateNextFruitUI(); initSizeChart();

    gameContainer.addEventListener('mousemove', updatePreview);
    gameContainer.addEventListener('click', dropFruit);
    
    // デバッグ用: 右クリックで連続落下
    gameContainer.addEventListener('mousedown', (e) => {
        if (e.button === 2) { // 右ボタン
            isRightMouseDown = true;
            dropFruit(e);
            debugDropInterval = setInterval(() => {
                if (isRightMouseDown) dropFruit(e);
            }, 100);
        }
    });

    window.addEventListener('mouseup', (e) => {
        if (e.button === 2) {
            isRightMouseDown = false;
            clearInterval(debugDropInterval);
        }
    });

    gameContainer.addEventListener('contextmenu', (e) => e.preventDefault());
    document.getElementById('retry-btn').onclick = () => location.reload();

    document.getElementById('shuffle-btn').onclick = (e) => {
        e.stopPropagation(); startBgm();
        if (!canDrop || isGameOver || shuffleCount <= 0) return;
        shuffleCount--;
        document.getElementById('shuffle-count').innerText = shuffleCount;
        currentFruitType = Math.floor(Math.random() * 5);
        updateCursorVisual();
        if (shuffleCount <= 0) document.getElementById('shuffle-btn').disabled = true;
    };

    // 音量調整スライダーのイベントリスナー
    const volumeSlider = document.getElementById('volume-slider');
    if (volumeSlider) {
        // 初期音量を設定
        setMasterVolume(volumeSlider.value / 100);

        volumeSlider.addEventListener('input', (e) => {
            const volume = e.target.value / 100;
            setMasterVolume(volume);
        });
    }
}

function initCursorFruit() {
    if (cursorFruitElement) cursorFruitElement.remove();
    cursorFruitElement = document.createElement('div');
    cursorFruitElement.style = "position:absolute; pointer-events:none; top:110px; transform:translate(-50%, -50%); opacity: 0.8; z-index:50;";
    gameContainer.appendChild(cursorFruitElement);
    updateCursorVisual();
}

function updateCursorVisual() {
    const f = FRUITS[currentFruitType], img = fruitImages[currentFruitType];
    cursorFruitElement.style.width = cursorFruitElement.style.height = (f.radius * 2) + "px";
    cursorFruitElement.innerHTML = "";
    if (img) { const pi = img.cloneNode(); pi.style.width = pi.style.height = "100%"; cursorFruitElement.appendChild(pi); }
}

function updatePreview(e) {
    if (!canDrop || isGameOver) return;
    const rect = gameContainer.getBoundingClientRect();
    const x = Math.max(FRUITS[currentFruitType].radius, Math.min(WIDTH - FRUITS[currentFruitType].radius, e.clientX - rect.left));
    cursorFruitElement.style.left = x + 'px';
    cursorFruitElement.style.display = 'block';
}

function dropFruit(e) {
    startBgm();
    const isDebugDrop = (e && e.button === 2) || isRightMouseDown;
    if ((!canDrop && !isDebugDrop) || isGameOver) return;
    
    dropSound.currentTime = 0; dropSound.play();
    if (!isDebugDrop) canDrop = false; 
    cursorFruitElement.style.display = 'none';
    
    let x;
    if (cursorFruitElement && cursorFruitElement.style.left) {
        x = parseFloat(cursorFruitElement.style.left);
    } else {
        const rect = gameContainer.getBoundingClientRect();
        x = Math.max(FRUITS[currentFruitType].radius, Math.min(WIDTH - FRUITS[currentFruitType].radius, e.clientX - rect.left));
    }
    
    const body = createFruitBody(x, 130, currentFruitType);
    body.isNew = true; setTimeout(() => body.isNew = false, 2000);
    Composite.add(engine.world, body);
    setTimeout(() => {
        currentFruitType = nextFruitType; nextFruitType = Math.floor(Math.random() * 5);
        updateCursorVisual(); updateNextFruitUI(); canDrop = true;
    }, 600);
}

function checkGameOver() {
    if (isGameOver) return;
    let isOverLine = false;
    const bodies = Composite.allBodies(engine.world);
    const countdownEl = document.getElementById('game-over-countdown');

    for (let body of bodies) {
        if (body.label && body.label.startsWith('fruit_') && !body.isNew) {
            // 速度チェックを削除し、純粋に位置だけで判定開始
            if (body.bounds.min.y < DEADLINE_Y) {
                isOverLine = true; break;
            }
        }
    }

    if (isOverLine) {
        if (gameOverStartTime === null) {
            gameOverStartTime = Date.now();
            countdownEl.classList.remove('hidden');
        }
        
        const elapsed = Date.now() - gameOverStartTime;
        const remaining = Math.ceil((3000 - elapsed) / 1000);
        
        if (remaining > 0) {
            countdownEl.innerText = remaining;
        }

        if (elapsed > 3000) {
            countdownEl.classList.add('hidden');
            triggerGameOver();
        }
    } else {
        gameOverStartTime = null;
        countdownEl.classList.add('hidden');
    }
}

function triggerGameOver() {
    isGameOver = true;
    bgm1.pause(); bgm2.pause(); gameoverSound.play();
    document.getElementById('game-over-screen').classList.remove('hidden');
    document.getElementById('final-score').innerText = score;
}

function updateNextFruitUI() {
    const img = fruitImages[nextFruitType], display = document.getElementById('next-fruit-display');
    display.innerHTML = "";
    if (img) { 
        const pi = img.cloneNode(); 
        pi.style.width = pi.style.height = "100px"; 
        display.appendChild(pi); 
    }
}

function initSizeChart() {
    const container = document.getElementById('size-chart-container');
    container.innerHTML = ""; 
    const radius = 55;
    const centerImg = document.createElement('div');
    centerImg.id = 'chart-center-img';
    container.appendChild(centerImg);
    const count = FRUITS.length;
    for (let i = 0; i < count; i++) {
        const item = document.createElement('div');
        item.className = 'chart-item';
        const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(angle) * radius, y = Math.sin(angle) * radius;
        item.style.left = `calc(50% + ${x}px - 12px)`;
        item.style.top = `calc(50% + ${y}px - 12px)`;
        if (fruitImages[i]) item.style.backgroundImage = `url(${fruitImages[i].src})`;
        container.appendChild(item);
    }
}

window.onload = init;