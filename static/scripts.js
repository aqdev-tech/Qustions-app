document.addEventListener('DOMContentLoaded', () => {
    const appContainer = document.getElementById('app-container');
    let roomCode = sessionStorage.getItem('roomCode');
    let playerId = sessionStorage.getItem('playerId');
    let pollInterval;

    // Configure toastr
    toastr.options = {
        "closeButton": true,
        "debug": false,
        "newestOnTop": true,
        "progressBar": true,
        "positionClass": "toast-top-right",
        "preventDuplicates": false,
        "onclick": null,
        "showDuration": "300",
        "hideDuration": "1000",
        "timeOut": "5000",
        "extendedTimeOut": "1000",
        "showEasing": "swing",
        "hideEasing": "linear",
        "showMethod": "fadeIn",
        "hideMethod": "fadeOut"
    };

    // Function to display errors
    const showError = (message) => {
        toastr.error(message, 'Error');
    };

    // Function to display success messages
    const showSuccess = (message) => {
        toastr.success(message, 'Success');
    };

    // Function to render the landing page
    const renderLandingPage = () => {
        clearInterval(pollInterval);
        roomCode = null;
        playerId = null;
        sessionStorage.removeItem('roomCode');
        sessionStorage.removeItem('playerId');

        appContainer.innerHTML = `
            <h1>Truth Connection</h1>
            <p>Deepen your connection through thoughtful questions.</p>
            <button id="create-room-btn">Create Room</button>
            <button id="join-room-btn">Join Room</button>
            <div id="room-input-area" class="hidden">
                <input type="text" id="room-code-input" placeholder="Enter Room Code">
                <button id="submit-join-room-btn">Join</button>
            </div>
        `;

        document.getElementById('create-room-btn').addEventListener('click', createRoom);
        document.getElementById('join-room-btn').addEventListener('click', () => {
            document.getElementById('room-input-area').classList.remove('hidden');
        });
        document.getElementById('submit-join-room-btn').addEventListener('click', joinRoom);
    };

    // Function to create a room
    const createRoom = async () => {
        try {
            const response = await fetch('/create_room', { method: 'POST' });
            const data = await response.json();
            if (data.room_code && data.player_id) {
                roomCode = data.room_code;
                playerId = data.player_id;
                sessionStorage.setItem('roomCode', roomCode);
                sessionStorage.setItem('playerId', playerId);
                showSuccess(`Room ${roomCode} created! Share the code to a friend.`);
                renderWaitingRoom(roomCode);
            } else {
                showError(data.error || 'Failed to create room.');
            }
        } catch (error) {
            showError('Network error. Please try again.');
        }
    };

    // Function to join a room
    const joinRoom = async () => {
        const inputRoomCode = document.getElementById('room-code-input').value;
        if (!inputRoomCode) {
            showError('Please enter a room code.');
            return;
        }
        try {
            const response = await fetch('/join_room', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ room_code: inputRoomCode })
            });
            const data = await response.json();
            if (data.status === 'joined' && data.room_code && data.player_id) {
                roomCode = data.room_code;
                playerId = data.player_id;
                sessionStorage.setItem('roomCode', roomCode);
                sessionStorage.setItem('playerId', playerId);
                showSuccess(`Joined room ${roomCode}!`);
                renderWaitingRoom(roomCode);
            } else {
                showError(data.error || 'Failed to join room.');
            }
        } catch (error) {
            showError('Network error. Please try again.');
        }
    };

    // Function to check room status (for polling)
    const checkRoomStatus = async () => {
        try {
            const response = await fetch(`/room_status?room_code=${roomCode}`);
            const data = await response.json();
            if (data.error) {
                showError(data.error);
                clearInterval(pollInterval);
                renderLandingPage();
                return;
            }

            const playerCountElement = document.getElementById('player-count');
            const startGameBtn = document.getElementById('start-game-btn');

            if (playerCountElement) {
                playerCountElement.innerText = `Players: ${data.player_count}/2`;
            }

            if (data.player_count === 2 && startGameBtn && startGameBtn.classList.contains('hidden')) {
                showSuccess('Another player has joined! You can now start the game.');
                startGameBtn.classList.remove('hidden');
                startGameBtn.addEventListener('click', () => startGame(roomCode));
            }
            
            if (data.game_started && data.current_question) {
                clearInterval(pollInterval);
                const questionResponse = await fetch(`/get_question?room_code=${roomCode}&player_id=${playerId}`);
                const questionData = await questionResponse.json();
                renderQuestionPage(questionData);
            }

        } catch (error) {
            console.error('Error checking room status:', error);
            showError('Lost connection to room. Please try again.');
            clearInterval(pollInterval);
            renderLandingPage();
        }
    };

    // Function to render the waiting room
    const renderWaitingRoom = (roomCode) => {
        appContainer.innerHTML = `
            <h2>Waiting for another player...</h2>
            <p>Share this room code: <strong>${roomCode}</strong></p>
            <p id="player-count">Players: 1/2</p>
            <button id="start-game-btn" class="hidden">Start Game</button>
        `;
        // Start polling for room status
        clearInterval(pollInterval); // Clear any existing interval
        pollInterval = setInterval(checkRoomStatus, 3000); // Poll every 3 seconds
    };

    // Function to start the game
    const startGame = async (roomCode) => {
        try {
            const response = await fetch('/start_game', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ room_code: roomCode, player_id: playerId })
            });
            const data = await response.json();
            if (data.status === 'game_started') {
                clearInterval(pollInterval); // Stop polling once game starts
                showSuccess('Game started!');
                renderQuestionPage(data);
            } else {
                showError(data.error || 'Failed to start game.');
            }
        } catch (error) {
            showError('Network error. Please try again.');
        }
    };

    // Function to render the question page
    const renderQuestionPage = (questionData) => {
        clearInterval(pollInterval); // Ensure polling is stopped
        appContainer.innerHTML = `
            <h2>Your Turn!</h2>
            <div id="question-card" class="question-card">
                <span id="category-badge" class="category-badge"></span>
                <p id="question-text" class="question-text"></p>
            </div>
            <textarea id="answer-input" placeholder="Type your answer here..."></textarea>
            <button id="submit-answer-btn">Submit Answer</button>
        `;

        if (questionData.question && questionData.category) {
            document.getElementById('category-badge').innerText = questionData.category;
            document.getElementById('question-text').innerText = questionData.question;
        } else {
            showError(questionData.error || 'Failed to load question.');
            return;
        }

        document.getElementById('submit-answer-btn').addEventListener('click', () => submitAnswer(roomCode));
    };

    // Function to submit an answer
    const submitAnswer = async (roomCode) => {
        const answer = document.getElementById('answer-input').value;
        if (!answer) {
            showError('Please type an answer.');
            return;
        }
        try {
            const response = await fetch('/submit_answer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ room_code: roomCode, player_id: playerId, answer: answer })
            });
            const data = await response.json();
            if (data.status === 'answer_submitted') {
                showSuccess('Answer submitted!');
                renderWaitingForOpponent(roomCode);
            } else {
                showError(data.error || 'Failed to submit answer.');
            }
        } catch (error) {
            showError('Network error. Please try again.');
        }
    };

    // Function to check if opponent has answered (for polling)
    const checkAnswersStatus = async () => {
        try {
            const response = await fetch(`/answers_status?room_code=${roomCode}`);
            const data = await response.json();
            if (data.error) {
                showError(data.error);
                clearInterval(pollInterval);
                renderLandingPage();
                return;
            }

            if (data.answers_submitted === 2) {
                clearInterval(pollInterval);
                revealAnswers(roomCode);
            }
        } catch (error) {
            console.error('Error checking answer status:', error);
            showError('Lost connection. Please try again.');
            clearInterval(pollInterval);
            renderLandingPage();
        }
    };

    // Function to render waiting for opponent's answer
    const renderWaitingForOpponent = (roomCode) => {
        appContainer.innerHTML = `
            <h2>Waiting for opponent's answer...</h2>
            <p>Your answer has been submitted.</p>
            <div class="typing-indicator">
                <span></span>
                <span></span>
                <span></span>
            </div>
        `;
        // Start polling for answers status
        clearInterval(pollInterval); // Clear any existing interval
        pollInterval = setInterval(checkAnswersStatus, 3000); // Poll every 3 seconds
    };

    // Function to reveal answers
    const revealAnswers = async (roomCode) => {
        clearInterval(pollInterval); // Ensure polling is stopped
        try {
            const response = await fetch(`/reveal_answers?room_code=${roomCode}&player_id=${playerId}`);
            const data = await response.json();
            if (data.your_answer && data.opponent_answer) {
                appContainer.innerHTML = `
                    <h2>Answers Revealed!</h2>
                    <div class="answer-reveal">
                        <p><strong>Your Answer:</strong> ${data.your_answer}</p>
                        <p><strong>Opponent's Answer:</strong> ${data.opponent_answer}</p>
                    </div>
                    <button id="next-question-btn">Next Question</button>
                    <button id="end-game-btn">End Game</button>
                `;
                document.getElementById('next-question-btn').addEventListener('click', () => nextQuestion(roomCode));
                document.getElementById('end-game-btn').addEventListener('click', renderLandingPage); // Go back to landing page
            } else {
                showError(data.error || 'Failed to reveal answers.');
            }
        } catch (error) {
            showError('Network error. Please try again.');
        }
    };

    // Function to get the next question
    const nextQuestion = async (roomCode) => {
        try {
            const response = await fetch('/next_question', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ room_code: roomCode, player_id: playerId })
            });
            const data = await response.json();
            if (data.status === 'next_question') {
                renderQuestionPage(data);
            } else if (data.status === 'game_over') {
                appContainer.innerHTML = `
                    <h2>Game Over!</h2>
                    <p>${data.message}</p>
                    <button id="play-again-btn">Play Again</button>
                `;
                document.getElementById('play-again-btn').addEventListener('click', renderLandingPage);
            } else {
                showError(data.error || 'Failed to get next question.');
            }
        } catch (error)_ {
            showError('Network error. Please try again.');
        }
    };

    // Initial render or resume game
    if (roomCode && playerId) {
        // Attempt to resume game state
        // This is a simplified resume. A more robust solution would check backend for actual game state.
        console.log(`Resuming game for room ${roomCode} and player ${playerId}`);
        renderWaitingRoom(roomCode); // Go to waiting room and let polling handle state
    } else {
        renderLandingPage();
    }
});
