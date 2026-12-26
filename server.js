const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 10e6 // До 10 МБ для картинок с компьютера
});

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123'; // Пароль ведущего

let state = {
  active: false,
  lot: null, // { title, image, startPrice, currentBid, leader }
  history: [] // [{ user, amount, time }]
};

app.use(express.static(path.join(__dirname, 'public')));

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

io.on('connection', (socket) => {
  // Отправляем текущее состояние новому подключившемуся
  socket.emit('state', state);

  // Участник делает ставку
  socket.on('place_bid', ({ user, amount }) => {
    if (!state.active || !state.lot) return;
    const bid = parseInt(amount, 10);
    const name = (user || '').trim().slice(0, 30);

    if (!name) return socket.emit('error_msg', 'Введите имя!');
    if (isNaN(bid) || bid <= state.lot.currentBid) {
      return socket.emit('error_msg', `Ставка должна быть выше ${state.lot.currentBid} КУБИКОВ`);
    }

    state.lot.currentBid = bid;
    state.lot.leader = name;
    state.history.unshift({
      user: name,
      amount: bid,
      time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    });
    if (state.history.length > 30) state.history.pop();

    io.emit('state', state);
  });

  // Админ выставляет новый лот
  socket.on('admin_start_lot', ({ password, title, image, startPrice }) => {
    if (password !== ADMIN_PASSWORD) {
      return socket.emit('admin_error', 'Неверный пароль!');
    }
    const price = parseInt(startPrice, 10) || 0;
    state = {
      active: true,
      lot: {
        title: title || 'Новый лот',
        image: image || '',
        startPrice: price,
        currentBid: price,
        leader: null
      },
      history: []
    };
    io.emit('state', state);
    io.emit('lot_started');
  });

  // Админ нажимает "Продано!"
  socket.on('admin_sell_lot', ({ password }) => {
    if (password !== ADMIN_PASSWORD) {
      return socket.emit('admin_error', 'Неверный пароль!');
    }
    if (!state.active || !state.lot) return;
    state.active = false;
    io.emit('lot_sold', {
      title: state.lot.title,
      winner: state.lot.leader || 'Никто',
      amount: state.lot.currentBid
    });
    io.emit('state', state);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Аукцион запущен на порту ${PORT}`));
