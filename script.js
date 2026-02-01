// 全局变量：棋盘数据、选中棋子、可走格子、当前回合、P2P连接核心
let chessboard = [];
let selectedIndex = -1;
let legalMoves = [];
let currentTurn = 'white'; // white=白方 black=黑方
let peer = null; // P2P核心对象
let conn = null; // 双方连接对象
let myPeerId = ''; // 自己的房间号/唯一ID
let isHost = false; // 是否是房主（房主白方，加入者黑方）

// 国际象棋初始棋子布局（黑上白下，符合正规规则）
const initPieces = [
    '♜', '♞', '♝', '♛', '♚', '♝', '♞', '♜',
    '♟', '♟', '♟', '♟', '♟', '♟', '♟', '♟',
    '',  '',  '',  '',  '',  '',  '',  '',
    '',  '',  '',  '',  '',  '',  '',  '',
    '',  '',  '',  '',  '',  '',  '',  '',
    '',  '',  '',  '',  '',  '',  '',  '',
    '♙', '♙', '♙', '♙', '♙', '♙', '♙', '♙',
    '♖', '♘', '♗', '♕', '♔', '♗', '♘', '♖'
];

// 页面加载完成后，自动初始化棋盘+P2P联机功能
window.onload = function() {
    initChessboard();
    initPeerP2P();
};

// 1. 初始化棋盘：生成8×8格子、渲染棋子、绑定点击事件
function initChessboard() {
    chessboard = [];
    const boardDom = document.getElementById('chessboard');
    boardDom.innerHTML = ''; // 清空棋盘

    for (let i = 0; i < 64; i++) {
        const row = Math.floor(i / 8);
        const col = i % 8;
        // 判断黑白格：行+列偶数=白格，奇数=黑格
        const isLight = (row + col) % 2 === 0;
        const piece = initPieces[i];
        // 判断棋子颜色
        const pieceColor = ['♙','♖','♘','♗','♕','♔'].includes(piece) ? 'white' : 'black';

        // 存入棋盘数据
        chessboard.push({ piece: piece, pieceColor: pieceColor });

        // 创建棋盘格子DOM
        const square = document.createElement('div');
        square.className = `square ${isLight ? 'light' : 'dark'}`;
        square.dataset.index = i;
        // 渲染棋子（非空格子才显示）
        if (piece) {
            square.innerHTML = `<span class="piece-${pieceColor}">${piece}</span>`;
        }
        // 格子点击事件：走棋/选棋
        square.onclick = () => clickSquare(i);
        boardDom.appendChild(square);
    }
}

// 2. 初始化P2P联机核心（PeerJS）：自动生成房间号，监听对方连接
function initPeerP2P() {
    // 生成随机唯一房间号，无需服务器
    peer = new Peer();
    // 连接成功，获取自己的房间号并显示
    peer.on('open', (id) => {
        myPeerId = id;
        document.getElementById('roomTip').innerText = `你的房间号：${myPeerId}`;
    });
    // 监听对方加入自己的房间（作为房主）
    peer.on('connection', (connection) => {
        conn = connection;
        isHost = true;
        currentTurn = 'white'; // 房主固定为白方，先出棋
        document.getElementById('turnTip').innerText = `白方回合，请走棋`;
        alert('对手已加入！你是白方，先出棋');
        // 监听对方走棋数据，实时同步
        conn.on('data', (data) => syncChessData(data));
    });
    // 连接错误提示
    peer.on('error', (err) => alert('联机初始化失败：' + err.message));
}

// 3. 创建房间：本质是展示自己的房间号，让对方加入
function createRoom() {
    if (!myPeerId) {
        alert('房间号生成中，请稍等1秒！');
        return;
    }
    isHost = true;
    currentTurn = 'white';
    alert(`房间创建成功！你的房间号：${myPeerId}\n让对手输入这个号码加入即可`);
}

// 4. 加入房间：输入对方房间号，建立P2P连接
function joinRoom() {
    const targetPeerId = document.getElementById('roomInput').value.trim();
    if (!targetPeerId) {
        alert('请输入对方的房间号！');
        return;
    }
    // 连接对方房间号
    conn = peer.connect(targetPeerId);
    isHost = false;
    currentTurn = 'black'; // 加入者固定为黑方，后出棋
    // 连接成功
    conn.on('open', () => {
        alert('成功加入房间！你是黑方，等待对手出棋');
        document.getElementById('turnTip').innerText = `黑方回合，等待对手`;
        // 监听对方走棋数据，实时同步
        conn.on('data', (data) => syncChessData(data));
    });
    // 连接失败（房间号错误/对方未创建房间）
    conn.on('error', (err) => alert('加入失败：' + err.message));
}

// 5. 点击格子核心逻辑：选棋→判断可走→走棋→同步给对方
function clickSquare(index) {
    // 未建立联机，禁止走棋
    if (!conn) {
        alert('请先让对手加入房间，建立联机后再走棋！');
        return;
    }
    // 不是自己的回合，禁止走棋
    if ((isHost && currentTurn !== 'white') || (!isHost && currentTurn !== 'black')) {
        alert('还没到你的回合，等待对手走棋！');
        return;
    }

    const targetGrid = chessboard[index];
    // 情况1：未选中棋子，点击选棋（只能选自己颜色的棋子）
    if (selectedIndex === -1) {
        // 点击空格，不操作
        if (!targetGrid.piece) return;
        // 点击对方棋子，不操作
        if (targetGrid.pieceColor !== currentTurn) {
            alert(`只能走自己的${currentTurn === 'white' ? '白' : '黑'}棋！`);
            return;
        }
        // 选中棋子，计算可走格子并高亮
        selectedIndex = index;
        legalMoves = calcLegalMoves(index);
        highlightGrids();
        return;
    }
    // 情况2：选中棋子后，点击自己→取消选中
    if (selectedIndex === index) {
        selectedIndex = -1;
        legalMoves = [];
        highlightGrids();
        return;
    }
    // 情况3：选中棋子后，点击可走格子→走棋+同步给对方
    if (legalMoves.includes(index)) {
        // 更新本地棋盘数据
        chessboard[index].piece = chessboard[selectedIndex].piece;
        chessboard[index].pieceColor = chessboard[selectedIndex].pieceColor;
        chessboard[selectedIndex].piece = '';
        chessboard[selectedIndex].pieceColor = '';
        // 重新渲染棋盘
        renderChessboard();
        // 取消选中和高亮
        selectedIndex = -1;
        legalMoves = [];
        // 切换回合
        currentTurn = currentTurn === 'white' ? 'black' : 'white';
        document.getElementById('turnTip').innerText = `${currentTurn === 'white' ? '白' : '黑'}方回合，请走棋`;
        // 关键：把最新棋盘数据发送给对方，实现实时同步
        sendChessDataToPeer();
        return;
    }
    // 情况4：点击不可走格子，提示
    alert('这个格子不能走！请选择高亮的可走格子');
}

// 6. 计算棋子可走格子：符合国际象棋正规走棋规则（兵/车/马/象/后/王）
function calcLegalMoves(fromIndex) {
    const fromRow = Math.floor(fromIndex / 8);
    const fromCol = fromIndex % 8;
    const fromPiece = chessboard[fromIndex].piece;
    const legal = [];

    // 遍历所有64个格子，判断是否可走
    for (let toIndex = 0; toIndex < 64; toIndex++) {
        if (fromIndex === toIndex) continue;
        const toRow = Math.floor(toIndex / 8);
        const toCol = toIndex % 8;
        const toPiece = chessboard[toIndex].piece;
        const toColor = chessboard[toIndex].pieceColor;

        // 不能走到自己的棋子格子上
        if (toPiece && toColor === currentTurn) continue;

        let canMove = false;
        // 根据棋子类型，判断走棋规则
        switch (fromPiece) {
            // 兵：白棋向上走，黑棋向下走，初始可走2格，斜向吃子
            case '♙':
            case '♟':
                const step = fromPiece === '♙' ? -1 : 1;
                const isFirstStep = fromPiece === '♙' ? fromRow === 6 : fromRow === 1;
                // 直走1格（空格）
                if (toRow === fromRow + step && toCol === fromCol && !toPiece) canMove = true;
                // 初始直走2格（无阻挡）
                else if (isFirstStep && toRow === fromRow + 2*step && toCol === fromCol && !toPiece && !chessboard[fromIndex + 8*step].piece) canMove = true;
                // 斜向1格吃子（有对方棋子）
                else if (toRow === fromRow + step && Math.abs(toCol - fromCol) === 1 && toPiece && toColor !== currentTurn) canMove = true;
                break;
            // 车：横竖直线走，无阻挡
            case '♖':
            case '♜':
                if ((toRow === fromRow || toCol === fromCol) && checkPathClear(fromIndex, toIndex)) canMove = true;
                break;
            // 马：走日字，可越子
            case '♘':
            case '♞':
                const rowDiff = Math.abs(toRow - fromRow);
                const colDiff = Math.abs(toCol - fromCol);
                if ((rowDiff === 1 && colDiff === 2) || (rowDiff === 2 && colDiff === 1)) canMove = true;
                break;
            // 象：斜线走，无阻挡
            case '♗':
            case '♝':
                if (Math.abs(toRow - fromRow) === Math.abs(toCol - fromCol) && checkPathClear(fromIndex, toIndex)) canMove = true;
                break;
            // 后：车+象结合，横竖斜线无阻挡
            case '♕':
            case '♛':
                if ((toRow === fromRow || toCol === fromCol || Math.abs(toRow - fromRow) === Math.abs(toCol - fromCol)) && checkPathClear(fromIndex, toIndex)) canMove = true;
                break;
            // 王：横竖斜线各走1格
            case '♔':
            case '♚':
                if (Math.abs(toRow - fromRow) <= 1 && Math.abs(toCol - fromCol) <= 1) canMove = true;
                break;
        }
        if (canMove) legal.push(toIndex);
    }
    return legal;
}

// 7. 检查棋子路径是否有阻挡（车/象/后用，马可越子）
function checkPathClear(fromIndex, toIndex) {
    const fromRow = Math.floor(fromIndex / 8);
    const fromCol = fromIndex % 8;
    const toRow = Math.floor(toIndex / 8);
    const toCol = toIndex % 8;

    // 横向走（同行）
    if (fromRow === toRow) {
        const step = fromCol < toCol ? 1 : -1;
        for (let col = fromCol + step; col !== toCol; col += step) {
            if (chessboard[fromRow * 8 + col].piece) return false;
        }
    }
    // 纵向走（同列）
    else if (fromCol === toCol) {
        const step = fromRow < toRow ? 1 : -1;
        for (let row = fromRow + step; row !== toRow; row += step) {
            if (chessboard[row * 8 + fromCol].piece) return false;
        }
    }
    // 斜线走
    else if (Math.abs(toRow - fromRow) === Math.abs(toCol - fromCol)) {
        const rowStep = fromRow < toRow ? 1 : -1;
        const colStep = fromCol < toCol ? 1 : -1;
        let row = fromRow + rowStep, col = fromCol + colStep;
        while (row !== toRow && col !== toCol) {
            if (chessboard[row * 8 + col].piece) return false;
            row += rowStep;
            col += colStep;
        }
    }
    return true;
}

// 8. 高亮选中棋子+可走格子（红框选棋子，浅黄色标可走）
function highlightGrids() {
    const allSquares = document.getElementsByClassName('square');
    // 先清除所有高亮
    for (let i = 0; i < allSquares.length; i++) {
        allSquares[i].classList.remove('square-selected', 'square-legal');
    }
    // 高亮选中的棋子（红框）
    if (selectedIndex !== -1) {
        allSquares[selectedIndex].classList.add('square-selected');
    }
    // 高亮可走的格子（浅黄色）
    for (let index of legalMoves) {
        allSquares[index].classList.add('square-legal');
    }
}

// 9. 重新渲染棋盘（走棋后更新棋子位置）
function renderChessboard() {
    const allSquares = document.getElementsByClassName('square');
    for (let i = 0; i < 64; i++) {
        const square = allSquares[i];
        const { piece, pieceColor } = chessboard[i];
        // 更新棋子显示
        square.innerHTML = piece ? `<span class="piece-${pieceColor}">${piece}</span>` : '';
    }
    // 重新高亮（如果有选中的棋子）
    highlightGrids();
}

// 10. 发送走棋数据给对方（P2P直接传输，无服务器）
function sendChessDataToPeer() {
    if (conn && conn.open) {
        conn.send({ chessboard: chessboard, currentTurn: currentTurn });
    }
}

// 11. 接收对方走棋数据，实时同步本地棋盘
function syncChessData(data) {
    chessboard = data.chessboard;
    currentTurn = data.currentTurn;
    renderChessboard();
    document.getElementById('turnTip').innerText = `${currentTurn === 'white' ? '白' : '黑'}方回合，请走棋`;
    alert('对手已走棋，现在到你的回合！');
}