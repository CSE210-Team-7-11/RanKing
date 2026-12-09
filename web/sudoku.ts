import { generate, getUniqueSolution } from "sudoku-core";

type Board = Array<number | null>;

type Change = {
    index: number;
    value: number | null;
    notes: number[];
    hintsRemaining: number;
};

const MS_PER_DAY = 86_400_000;
const HINT_LIMIT = 3;

const boardElement = document.querySelector<HTMLDivElement>("#board");
const statusElement = document.querySelector<HTMLParagraphElement>("#status");
const timerElement = document.querySelector<HTMLOutputElement>("#timer");
const numberPadElement = document.querySelector<HTMLDivElement>("#number-pad");
const newGameButton = document.querySelector<HTMLButtonElement>("#new-game");
const solveButton = document.querySelector<HTMLButtonElement>("#solve");
const noteModeButton = document.querySelector<HTMLButtonElement>("#note-mode");
const eraseButton = document.querySelector<HTMLButtonElement>("#erase");
const undoButton = document.querySelector<HTMLButtonElement>("#undo");
const hintButton = document.querySelector<HTMLButtonElement>("#hint");

if (
    !boardElement ||
    !statusElement ||
    !timerElement ||
    !numberPadElement ||
    !newGameButton ||
    !solveButton ||
    !noteModeButton ||
    !eraseButton ||
    !undoButton ||
    !hintButton
) {
    throw new Error("Sudoku page elements are missing");
}

const board = boardElement;
const status = statusElement;
const timer = timerElement;
const numberPad = numberPadElement;
const newGameControl = newGameButton;
const solveControl = solveButton;
const noteModeControl = noteModeButton;
const eraseControl = eraseButton;
const undoControl = undoButton;
const hintControl = hintButton;

let puzzle: Board = [];
let givens: Board = [];
let solution: number[] = [];
let notes: Array<Set<number>> = [];
let history: Change[] = [];
let dailySeed = 0;
let startedAt = 0;
let scored = false;
let activeCell: number | null = null;
let selectedDigit: number | null = null;
let notesEnabled = false;
let hintsRemaining = HINT_LIMIT;
let timerInterval: number | undefined;

/** UTC day number — same seed for everyone until the next UTC midnight. */
function getDailySeed(): number {
    return Math.floor(Date.now() / MS_PER_DAY);
}

function elapsedSeconds(): number {
    return Math.max(0, Math.round((Date.now() - startedAt) / 1000));
}

function formatTime(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = seconds % 60;
    const clock = [minutes, remainingSeconds].map((part) => String(part).padStart(2, "0")).join(":");
    return hours > 0 ? `${String(hours).padStart(2, "0")}:${clock}` : clock;
}

function updateTimer(): void {
    timer.value = formatTime(elapsedSeconds());
}

function updateControls(): void {
    solveControl.disabled = scored;
    undoControl.disabled = history.length === 0 || scored;
    hintControl.disabled = hintsRemaining === 0 || scored;
    eraseControl.disabled = scored;
    noteModeControl.disabled = scored;
    hintControl.textContent = `Hint (${hintsRemaining} left)`;
    noteModeControl.textContent = `Notes: ${notesEnabled ? "on" : "off"}`;
    noteModeControl.setAttribute("aria-pressed", String(notesEnabled));
}

function updateHighlights(): void {
    const cells = board.querySelectorAll<HTMLDivElement>(".cell-container");
    cells.forEach((cell, index) => {
        const row = Math.floor(index / 9);
        const column = index % 9;
        const activeRow = activeCell === null ? -1 : Math.floor(activeCell / 9);
        const activeColumn = activeCell === null ? -1 : activeCell % 9;
        const inActiveBox =
            activeCell !== null &&
            Math.floor(row / 3) === Math.floor(activeRow / 3) &&
            Math.floor(column / 3) === Math.floor(activeColumn / 3);

        cell.classList.toggle(
            "related",
            activeCell !== null &&
                (row === activeRow || column === activeColumn || inActiveBox),
        );
        cell.classList.toggle("selected", index === activeCell);
        cell.classList.toggle(
            "same-number",
            selectedDigit !== null && puzzle[index] === selectedDigit,
        );
    });

    numberPad.querySelectorAll<HTMLButtonElement>("button[data-digit]").forEach((button) => {
        button.setAttribute("aria-pressed", String(Number(button.dataset.digit) === selectedDigit));
    });
}

function renderNumberPad(): void {
    numberPad.replaceChildren();
    for (let digit = 1; digit <= 9; digit += 1) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = String(digit);
        button.dataset.digit = String(digit);
        button.setAttribute("aria-label", `Enter ${digit}`);
        button.addEventListener("click", () => selectDigit(digit));
        numberPad.append(button);
    }
}

function syncCell(index: number): void {
    const container = board.querySelector<HTMLDivElement>(`.cell-container[data-index="${index}"]`);
    const input = container?.querySelector<HTMLInputElement>("input");
    container?.classList.toggle("incorrect", puzzle[index] !== null && puzzle[index] !== solution[index]);
    const notesElement = container?.querySelector<HTMLDivElement>(".cell-notes");
    if (!input || !notesElement) {
        return;
    }

    input.value = puzzle[index] === null ? "" : String(puzzle[index]);
    const digits = [...(notes[index] ?? [])].sort();
    if (digits.length) input.setAttribute("aria-description", "Notes: " + digits.join(", "));
    else input.removeAttribute("aria-description");
    notesElement.replaceChildren();
    for (let digit = 1; digit <= 9; digit += 1) {
        const note = document.createElement("span");
        note.textContent = notes[index]?.has(digit) ? String(digit) : "";
        notesElement.append(note);
    }
}

function renderBoard(): void {
    board.replaceChildren();

    puzzle.forEach((given, index) => {
        const container = document.createElement("div");
        container.className = "cell-container";
        container.dataset.index = String(index);

        const input = document.createElement("input");
        input.className = given === null ? "cell" : "cell given";
        input.type = "text";
        input.inputMode = "numeric";
        input.maxLength = 1;
        input.setAttribute("aria-label", `Row ${Math.floor(index / 9) + 1}, column ${(index % 9) + 1}`);
        input.setAttribute("role", "gridcell");
        input.dataset.index = String(index);

        if (given !== null) {
            input.value = String(given);
            input.readOnly = true;
        }
        input.addEventListener("focus", () => selectCell(index));
        input.addEventListener("click", () => selectCell(index));
        if (given === null) {
            input.addEventListener("input", handleEntry);
        }

        const notesElement = document.createElement("div");
        notesElement.className = "cell-notes";
        notesElement.setAttribute("aria-hidden", "true");

        container.append(input, notesElement);
        board.append(container);
        syncCell(index);
    });

    updateHighlights();
}

function reportSolve(): void {
    if (scored) {
        return;
    }
    scored = true;
    const scoreSeconds = elapsedSeconds();
    if (timerInterval !== undefined) {
        window.clearInterval(timerInterval);
        timerInterval = undefined;
    }
    updateTimer();
    status.textContent = `Puzzle complete in ${scoreSeconds}s!`;
    updateControls();
    board.querySelectorAll("input").forEach(input => input.readOnly = true);
    window.parent.postMessage(
        { type: "sudoku-solved", seed: dailySeed, scoreSeconds },
        "*",
    );
}

function checkComplete(): void {
    if (solution.length === 81 && solution.every((digit, index) => puzzle[index] === digit)) {
        reportSolve();
    }
}

function saveChange(index: number): void {
    history.push({
        index,
        value: puzzle[index] ?? null,
        notes: [...(notes[index] ?? [])],
        hintsRemaining,
    });
    updateControls();
}

function setValue(index: number, value: number | null): void {
    if (puzzle[index] === value && notes[index]?.size === 0) {
        syncCell(index);
        return;
    }
    saveChange(index);
    puzzle[index] = value;
    notes[index] = new Set<number>();
    syncCell(index);
    updateHighlights();

    if (value !== null && solution[index] !== value) {
        status.textContent = "That number does not belong there.";
        return;
    }

    status.textContent = "";
    checkComplete();
}

function toggleNote(index: number, digit: number): void {
    const cellNotes = notes[index];
    if (!cellNotes || puzzle[index] !== null) {
        return;
    }

    saveChange(index);
    if (cellNotes.has(digit)) {
        cellNotes.delete(digit);
    } else {
        cellNotes.add(digit);
    }
    syncCell(index);
}

function selectCell(index: number): void {
    activeCell = index;
    updateHighlights();
}

function selectDigit(digit: number): void {
    selectedDigit = digit;
    updateHighlights();

    if (activeCell === null || givens[activeCell] !== null || scored) {
        return;
    }
    if (notesEnabled) {
        toggleNote(activeCell, digit);
    } else {
        setValue(activeCell, digit);
    }
}

function handleEntry(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement)) {
        return;
    }

    const index = Number(input.dataset.index);
    const digit = /^[1-9]$/.test(input.value) ? Number(input.value) : null;
    syncCell(index);
    selectCell(index);

    if (scored) {
        syncCell(index);
        return;
    }

    if (digit !== null) {
        selectedDigit = digit;
        updateHighlights();
        if (notesEnabled) {
            toggleNote(index, digit);
        } else {
            setValue(index, digit);
        }
    } else {
        setValue(index, null);
    }
}

function eraseSelectedCell(): void {
    if (activeCell === null || givens[activeCell] !== null || scored) {
        return;
    }
    setValue(activeCell, null);
    status.textContent = "";
}

function undo(): void {
    const change = history.pop();
    if (!change || scored) {
        return;
    }
    puzzle[change.index] = change.value;
    notes[change.index] = new Set(change.notes);
    hintsRemaining = change.hintsRemaining;
    syncCell(change.index);
    status.textContent = "";
    updateControls();
    updateHighlights();
}

function useHint(): void {
    if (activeCell === null || scored || hintsRemaining === 0) {
        return;
    }
    if (puzzle[activeCell] !== null) {
        status.textContent = "Select an empty cell to use a hint.";
        return;
    }

    saveChange(activeCell);
    puzzle[activeCell] = solution[activeCell] ?? null;
    notes[activeCell] = new Set<number>();
    hintsRemaining -= 1;
    status.textContent = "";
    syncCell(activeCell);
    updateControls();
    updateHighlights();
    checkComplete();
}

function fillSolution(): void {
    if (solution.length !== 81 || scored) {
        return;
    }

    puzzle = solution.slice();
    notes = Array.from({ length: 81 }, () => new Set<number>());
    board.querySelectorAll<HTMLInputElement>("input.cell").forEach((input, index) => {
        input.value = String(solution[index]);
        input.readOnly = true;
        syncCell(index);
    });
    window.clearInterval(timerInterval);
    scored = true;
    updateControls();
    board.querySelectorAll(".cell-notes").forEach(el => el.replaceChildren());
    status.textContent = "Solution shown. Time not saved.";
}

function startNewGame(): void {
    dailySeed = getDailySeed();
    try {
        puzzle = generate("L3", { seed: dailySeed });
        givens = puzzle.slice();
        const solved = getUniqueSolution(puzzle);
        solution = solved ?? [];
        startedAt = Date.now();
        scored = false;
        notes = Array.from({ length: 81 }, () => new Set<number>());
        history = [];
        activeCell = null;
        selectedDigit = null;
        notesEnabled = false;
        hintsRemaining = HINT_LIMIT;
        status.textContent = "";
        renderBoard();
        renderNumberPad();
        window.parent.postMessage({ type: "sudoku-started", seed: dailySeed }, "*");
        updateControls();
        updateTimer();
        if (timerInterval !== undefined) {
            window.clearInterval(timerInterval);
        }
        timerInterval = window.setInterval(updateTimer, 1000);
    } catch (error) {
        console.error("Unable to generate a Sudoku puzzle", error);
        status.textContent = "Could not create a puzzle. Try again.";
    }
}

function confirmAction(message: string, action: () => void) {
    const dialog = document.querySelector("dialog")!;
    dialog.querySelector("p")!.textContent = message;
    dialog.returnValue = "cancel";
    for (const button of dialog.querySelectorAll("button")) {
        button.onclick = () => dialog.close(button.value);
    }
    dialog.onclose = () => {
        if (dialog.returnValue === "confirm") action();
    };
    dialog.showModal();
}

newGameControl.onclick = () => scored ? startNewGame() : confirmAction("Restart today's puzzle and reset the timer?", startNewGame);
solveControl.onclick = () => confirmAction("Reveal the solution? This ends your attempt without saving a time.", fillSolution);

board.addEventListener("keydown", event => {
    if (activeCell === null) return;
    const index = activeCell;
    const steps: Record<string, number> = {
        ArrowLeft: index % 9 === 0 ? 0 : -1, ArrowRight: index % 9 === 8 ? 0 : 1,
        ArrowUp: -9, ArrowDown: 9,
    };
    const step = steps[event.key];
    if (step !== undefined) {
        event.preventDefault();
        board.querySelectorAll("input")[index + step]?.focus();
    } else if (/^[1-9]$/.test(event.key)) {
        event.preventDefault();
        selectDigit(Number(event.key));
    } else if (["Backspace", "Delete"].includes(event.key)) {
        event.preventDefault();
        eraseSelectedCell();
    }
});
noteModeControl.addEventListener("click", () => {
    notesEnabled = !notesEnabled;
    updateControls();
});
eraseControl.addEventListener("click", eraseSelectedCell);
undoControl.addEventListener("click", undo);
hintControl.addEventListener("click", useHint);
startNewGame();
