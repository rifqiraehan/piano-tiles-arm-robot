// Game Configuration
const COLS = 3;
const ROWS_ON_SCREEN = 4;
let gameSpeed = 3;

// Robot Configuration
const colAngles = [94, 90, 86]; // Degrees for columns 0 (left), 1 (mid), 2 (right)
const neutralUp = 2185; // Neutral position for press servo (#1)
const pressDown = 2235; // Down position for press
const pressUp = 2175; // Up position after press
const originTheta1 = 90; // Origin angle for theta1
const originUp = 2220; // Origin position for #1
const moveTime = 100; // Time for move command (ms)
const pressDelay = 500; // Delay while pressing (ms)
const baudRate = 115200;

// Global Variables
let tiles = [];
let tileWidth;
let tileHeight;
let score;
let playing;
let won;
let countdown;
let countdownTimer;
let outZoneY;

// Serial Variables
let port = null;
let writer = null;
let isConnected = false;

// global web socket variables
let ws = null;

// Tone.js & Song Variables
let synth;
let audioStarted = false;

// "Gundhul Pacul" melody
const songNotes = [
  'C4', 'E4', 'C4', 'E4', 'F4', 'G4', 'G4',
  'B4', 'C5', 'B4', 'C5', 'B4', 'G4',
  'C4', 'E4', 'C4', 'E4', 'F4', 'G4', 'G4',
  'B4', 'C5', 'B4', 'C5', 'B4', 'G4',
  'C4', 'E4', 'G4', 'F4', 'F4', 'G4', 'F4', 'E4', 'C4', 'F4', 'E4', 'C4',
  'C4', 'E4', 'G4', 'F4', 'F4', 'G4', 'F4', 'E4', 'C4', 'F4', 'E4', 'C4'
];
let songIndex = 0;

const WINNING_SCORE = songNotes.length;

// P5.js Core Functions

function setup() {
  createCanvas(windowWidth, windowHeight);

  tileWidth = width / COLS;
  tileHeight = height / ROWS_ON_SCREEN;

  outZoneY = height - 10;

  textAlign(CENTER, CENTER);

  // Initialize the synthesizer
  synth = new Tone.PolySynth(Tone.Synth).toDestination();

  // Add connect button for serial
  let connectButton = createButton('Connect Robot');
  connectButton.position(10, 10);
  connectButton.mousePressed(toggleSerialConnection);

  // Add origin button beside connect button
  let originButton = createButton('Origin');
  originButton.position(130, 10); // Adjusted position
  originButton.mousePressed(sendOriginCommands);

  restartGame();
}

// toggleSerialConnection using WebSocket
async function toggleSerialConnection() {
  if (isConnected) {
    // Disconnect
    if (ws) ws.close();
    isConnected = false;
    selectAll('button')[0].html('Connect Robot');
    console.log('WebSocket disconnected');
  } else {
    // Connect
    try {
      ws = new WebSocket('ws://localhost:3000');
      ws.onopen = () => {
        isConnected = true;
        selectAll('button')[0].html('Disconnect Robot');
        console.log('WebSocket connected');
      };
      ws.onclose = () => {
        isConnected = false;
        console.log('WebSocket closed');
      };
      ws.onerror = (error) => {
        console.error('WebSocket error:', error);
      };
    } catch (error) {
      console.error('WebSocket connection failed:', error);
    }
  }
}

function draw() {
  background(255);

  if (playing) {
    for (let tile of tiles) {
      tile.y += gameSpeed;
    }

    // Check if current target tile has entered the screen and send move if not sent
    let targetTile = getLowestBlackTile();
    if (targetTile && !targetTile.moveSent && targetTile.y + tileHeight > 0) {
      targetTile.moveSent = true;
      robotMove(targetTile.col);
    }
  }

  drawTiles();
  drawOutZone();
  checkLossCondition();

  handleState();

  removeOffscreenTiles();
}

function getLowestBlackTile() {
  let target = null;
  for (let tile of tiles) {
    if (tile.type === 0 && (!target || tile.y > target.y)) {
      target = tile;
    }
  }
  return target;
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  tileWidth = width / COLS;
  tileHeight = height / ROWS_ON_SCREEN;
  outZoneY = height - 10;
  restartGame();
}

/**
* Handles all user touch/mouse input.
*/
async function mousePressed() {

  // Handle starting the audio context on first click
  if (!audioStarted) {
    await Tone.start();
    console.log('Audio Context Started');
    audioStarted = true;
  }

  if (!playing) {
    if (countdown === 0) {
      restartGame();
    }
    return;
  }

  // Find the target tile (lowest black tile)
  let targetTile = getLowestBlackTile();
  if (!targetTile) return;

  // Find which tile was actually clicked
  let clickedTile = null;

  for (let i = tiles.length - 1; i >= 0; i--) {
    let t = tiles[i];
    if (mouseX > t.x && mouseX < t.x + t.w &&
      mouseY > t.y && mouseY < t.y + t.h) {

      clickedTile = t;
      break;
    }
  }

  if (clickedTile === null) {
    return;
  }

  // Compare clicked tile with target tile
  if (clickedTile === targetTile) {
    // CORRECT!
    score++;
    targetTile.type = 2;
    gameSpeed += 0.1;

    // Play the next note in the song
    playNextNote();

    // Send press command to robot
    await robotPressAction();

    if (score >= WINNING_SCORE) {
      endGame(true);
    }
  } else {
    // WRONG!
    clickedTile.type = -1;
    endGame(false);
  }
}

// Tone.js Function
function playNextNote() {
  if (!synth) return;

  // Get the note from our song array
  const note = songNotes[songIndex];

  if (note) { // Only play if the note is not 'null' (a rest)
    synth.triggerAttackRelease(note, '8n');
  }

  // Move to the next note
  songIndex++;
  // Loop the song from the beginning if it ends
  if (songIndex >= songNotes.length) {
    songIndex = 0;
  }
}


// Game Logic Functions
function drawTiles() {
  noStroke();

  for (let tile of tiles) {
    if (tile.type === 0) {
      fill(0); // Black
    } else if (tile.type === 1) {
      fill(255); // White
    } else if (tile.type === 2) {
      fill(150); // Gray for "pressed"
    } else {
      fill(255, 0, 0); // Red (missed)
    }
    rect(tile.x, tile.y, tile.w, tile.h);
  }

  stroke(100); // Set line color (gray)
  strokeWeight(0.5); // Set line thickness

  // Line between col 1 and 2
  line(tileWidth, 0, tileWidth, height);

  // Line between col 2 and 3
  line(tileWidth * 2, 0, tileWidth * 2, height);
}

function drawOutZone() {
  fill(255, 0, 0, 100); // Translucent red
  rect(0, outZoneY, width, height - outZoneY);
}

function checkLossCondition() {
  if (!playing) return;

  for (let tile of tiles) {
    if (tile.type === 0 && tile.y + tile.h > outZoneY + gameSpeed) {
      tile.type = -1;
      endGame(false);
      break;
    }
  }
}

function removeOffscreenTiles() {
  for (let i = tiles.length - 1; i >= 0; i--) {
    if (tiles[i].y > height) {
      tiles.splice(i, 1);
    }
  }
}

function restartGame() {
  tiles = [];
  score = 0;
  gameSpeed = 3;
  playing = false;
  won = false;
  countdown = 3;
  countdownTimer = millis();

  // Reset the song index
  songIndex = 0;

  let currentY = -height * 2; // Start higher to account for more rows

  // Track the previous black column to avoid repeats
  let lastBlackCol = -1;

  for (let i = songNotes.length - 1; i >= 0; i--) {
    // Get the note index for this row (in tapping order: 0 is first tapped)
    let noteIndex = songNotes.length - 1 - i;
    let currentNote = songNotes[noteIndex];

    // Choose blackCol based on whether the note is the same as the previous note
    let blackCol;
    if (noteIndex === 0) {
      // First row: any column
      blackCol = floor(random(COLS));
    } else {
      let previousNote = songNotes[noteIndex - 1];
      if (currentNote === previousNote) {
        // use the same column as previous
        blackCol = lastBlackCol;
      } else {
        // random column != lastBlackCol
        blackCol = floor(random(COLS));
        while (blackCol === lastBlackCol) {
          blackCol = floor(random(COLS));
        }
      }
    }
    lastBlackCol = blackCol;

    // Create the 3 tiles for this row
    for (let j = 0; j < COLS; j++) {
      let tile = {
        x: j * tileWidth,
        y: currentY, // Assign the Y for this row
        type: (j === blackCol) ? 0 : 1, // 0 for black, 1 for white
        w: tileWidth,
        h: tileHeight,
        col: j
      };
      if (tile.type === 0) {
        tile.moveSent = false;
      }
      tiles.push(tile);
    }

    // Move "up" (more negative) for the next row
    currentY -= tileHeight;
  }

  // Send robot to origin on restart
  robotOrigin();
}

function endGame(didWin) {
  playing = false;
  won = didWin;
  countdown = 0;

  // Send robot to origin on game end
  robotOrigin();
}

function handleState() {
  if (countdown > 0) {
    fill(255, 0, 0);
    textSize(width / 5);
    text(countdown, width / 2, height / 2);

    if (millis() - countdownTimer > 1000) {
      countdown--;
      countdownTimer = millis();
      if (countdown === 0) {
        playing = true;
      }
    }
  }
  else if (!playing) {
    if (won) {
      fill(60, 200, 60);
      textSize(width / 8);
      text("You Win!", width / 2, height / 2 - 50);
    } else {
      fill(200, 60, 60);
      textSize(width / 8);
      text("Game Over!", width / 2, height / 2 - 50);
    }
    fill(255);
    textSize(width / 15);
    text("Score: " + score, width / 2, height / 2 + 50);
    text("Click to Restart", width / 2, height / 2 + 120);
  }
  else {
    fill(255, 255, 0);
    textSize(width / 10);
    text(score + " / " + WINNING_SCORE, width / 2, tileHeight / 2);
  }
}

// Robot Control Functions
function angleToPulse(servoId, angle) {
  switch (servoId) {
    case 0: // Base: 0-180° → 2390-640µs
      return interpolate(angle, 0, 2390, 180, 640);
    case 2: // Link 2: -90-90° → 2450-670µs
      return interpolate(angle, -90, 2450, 90, 670);
    case 3: // Link 3: -90-90° → 2400-610µs
      return interpolate(angle, -90, 2400, 90, 610);
    default:
      return 1500;
  }
}

function interpolate(x, x1, y1, x2, y2) {
  return y1 + (x - x1) * (y2 - y1) / (x2 - x1);
}

// sendCommand using WebSocket
async function sendCommand(cmd) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(cmd);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function robotOrigin() {
  const theta1 = originTheta1;
  const theta2 = 0;
  const theta3 = 0;

  const p0 = Math.round(angleToPulse(0, theta1));
  const p2 = Math.round(angleToPulse(2, theta2));
  const p3 = Math.round(angleToPulse(3, theta3));

  const cmd = `#0 P${p0} #1 P${originUp} #2 P${p2} #3 P${p3} T800\r\n`;
  await sendCommand(cmd);
}

async function robotMove(col) {
  const theta1 = colAngles[col];
  const theta2 = 0;
  const theta3 = 0;

  const p0 = Math.round(angleToPulse(0, theta1));
  const p2 = Math.round(angleToPulse(2, theta2));
  const p3 = Math.round(angleToPulse(3, theta3));

  // Move to position with neutral up
  const moveCmd = `#0 P${p0} #1 P${neutralUp} #2 P${p2} #3 P${p3} T${moveTime}\r\n`;
  await sendCommand(moveCmd);
  await delay(moveTime + 50); // Buffer time
}

async function robotPressAction() {
  // Press down
  const pressCmd = `#1 P${pressDown} T100\r\n`;
  await sendCommand(pressCmd);
  await delay(pressDelay);

  // Release up
  const upCmd = `#1 P${pressUp} T200\r\n`;
  await sendCommand(upCmd);
}

async function sendOriginCommands() {
  if (!isConnected) {
    alert("Port belum terbuka. Silakan Connect terlebih dahulu.");
    return;
  }
  await sendCommand("#0 P1544 T1000\r\n");
  await sendCommand("#1 P2220 T1000\r\n");
  await sendCommand("#2 P1467 T1000\r\n");
  await sendCommand("#3 P1456 T1000\r\n");
}