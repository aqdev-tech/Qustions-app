from flask import Flask, render_template, request, jsonify
import uuid
import random
import os

app = Flask(__name__)

# Global storage for questions and rooms
questions = {}
rooms = {} # room_code: {players: [...], current_question: {...}, ..., used_questions: []}

def load_questions():
    global questions
    questions_file_path = 'questions.txt'
    current_category = None
    
    if not os.path.exists(questions_file_path):
        print(f"Error: {questions_file_path} not found.")
        return

    with open(questions_file_path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            if line.startswith('[') and line.endswith(']'):
                current_category = line[1:-1]
                questions[current_category] = []
            elif current_category:
                questions[current_category].append(line)
    print(f"Loaded {sum(len(q) for q in questions.values())} questions across {len(questions)} categories.")

def generate_room_code():
    while True:
        code = str(uuid.uuid4())[:6].upper()
        if code not in rooms:
            return code

def get_new_question(room_code):
    if not questions:
        return None, None
    
    room = rooms.get(room_code)
    if not room:
        return None, None

    available_questions = []
    for category, qs in questions.items():
        for q in qs:
            if q not in room['used_questions']:
                available_questions.append((category, q))
    
    if not available_questions:
        return None, None # No more unique questions

    category, question = random.choice(available_questions)
    room['used_questions'].append(question)
    
    return category, question

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/create_room', methods=['POST'])
def create_room():
    room_code = generate_room_code()
    player_id = str(uuid.uuid4())
    rooms[room_code] = {
        'players': [{ 'id': player_id, 'answer': None }],
        'current_question': None,
        'answers_submitted': 0,
        'game_started': False,
        'used_questions': []
    }
    print(f"Room {room_code} created by player {player_id}")
    return jsonify({'room_code': room_code, 'player_id': player_id})

@app.route('/join_room', methods=['POST'])
def join_room():
    data = request.get_json()
    room_code = data.get('room_code').upper()
    
    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    if len(rooms[room_code]['players']) >= 2:
        return jsonify({'error': 'Room is full'}), 400

    player_id = str(uuid.uuid4())
    rooms[room_code]['players'].append({ 'id': player_id, 'answer': None })
    print(f"Player {player_id} joined room {room_code}")
    return jsonify({'status': 'joined', 'room_code': room_code, 'player_id': player_id})

@app.route('/room_status', methods=['GET'])
def room_status():
    room_code = request.args.get('room_code').upper()
    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    room = rooms[room_code]
    return jsonify({
        'player_count': len(room['players']),
        'game_started': room['game_started'],
        'current_question': room['current_question'] is not None
    })

@app.route('/start_game', methods=['POST'])
def start_game():
    data = request.get_json()
    room_code = data.get('room_code').upper()
    player_id = data.get('player_id')

    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    room = rooms[room_code]
    if len(room['players']) < 2:
        return jsonify({'error': 'Not enough players to start the game'}), 400
    
    if room['game_started']:
        return jsonify({'error': 'Game already started'}), 400

    room['game_started'] = True
    category, question = get_new_question(room_code)
    if not question:
        return jsonify({'error': 'No more questions available'}), 400
        
    room['current_question'] = {'category': category, 'question': question}
    
    for player in room['players']:
        player['answer'] = None
    room['answers_submitted'] = 0

    print(f"Game started in room {room_code} by player {player_id}")
    return jsonify({'status': 'game_started', 'category': category, 'question': question})

@app.route('/get_question', methods=['GET'])
def get_question():
    room_code = request.args.get('room_code').upper()
    player_id = request.args.get('player_id')

    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    room = rooms[room_code]
    if not any(p['id'] == player_id for p in room['players']):
        return jsonify({'error': 'Player not in room'}), 403

    if not room['game_started'] or not room['current_question']:
        return jsonify({'error': 'Game not started or no question available'}), 400
    
    return jsonify(room['current_question'])

@app.route('/submit_answer', methods=['POST'])
def submit_answer():
    data = request.get_json()
    room_code = data.get('room_code').upper()
    player_id = data.get('player_id')
    answer = data.get('answer')

    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    room = rooms[room_code]
    player_found = False
    for player in room['players']:
        if player['id'] == player_id:
            if player['answer'] is None: # Prevent double submission
                player['answer'] = answer
                room['answers_submitted'] += 1
            player_found = True
            break
    
    if not player_found:
        return jsonify({'error': 'Player not in room'}), 403

    print(f"Player {player_id} submitted answer in room {room_code}. Total submitted: {room['answers_submitted']}")
    return jsonify({'status': 'answer_submitted', 'answers_submitted': room['answers_submitted']})

@app.route('/answers_status', methods=['GET'])
def answers_status():
    room_code = request.args.get('room_code').upper()
    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    room = rooms[room_code]
    return jsonify({
        'answers_submitted': room['answers_submitted']
    })

@app.route('/reveal_answers', methods=['GET'])
def reveal_answers():
    room_code = request.args.get('room_code').upper()
    player_id = request.args.get('player_id')

    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    room = rooms[room_code]
    if room['answers_submitted'] < 2:
        return jsonify({'error': 'Not all players have submitted answers yet'}), 400

    your_answer = None
    opponent_answer = None

    for player in room['players']:
        if player['id'] == player_id:
            your_answer = player['answer']
        else:
            opponent_answer = player['answer']
    
    if your_answer is None or opponent_answer is None:
        return jsonify({'error': 'Could not retrieve all answers'}), 500

    return jsonify({
        'status': 'answers_revealed',
        'your_answer': your_answer,
        'opponent_answer': opponent_answer
    })

@app.route('/next_question', methods=['POST'])
def next_question():
    data = request.get_json()
    room_code = data.get('room_code').upper()
    player_id = data.get('player_id')

    if room_code not in rooms:
        return jsonify({'error': 'Room not found'}), 404
    
    room = rooms[room_code]
    if not any(p['id'] == player_id for p in room['players']):
        return jsonify({'error': 'Player not in room'}), 403

    category, question = get_new_question(room_code)
    if not question:
        return jsonify({'status': 'game_over', 'message': 'You have answered all the questions!'})

    room['current_question'] = {'category': category, 'question': question}
    for player in room['players']:
        player['answer'] = None
    room['answers_submitted'] = 0

    print(f"New question for room {room_code}")
    return jsonify({'status': 'next_question', 'category': category, 'question': question})

@app.route('/health', methods=['GET'])
def health_check():
    return jsonify({'status': 'healthy'}), 200

if __name__ == '__main__':
    load_questions()
    app.run(debug=True)
