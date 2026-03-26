// ====== Helpers ======
const $ = (s) => document.querySelector(s);
const nowISO = () => new Date().toISOString();
const uid = (p="ID") => `${p}_${Math.random().toString(16).slice(2)}_${Date.now()}`;

function getStore(key, fallback){
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : fallback;
}
function setStore(key, val){ localStorage.setItem(key, JSON.stringify(val)); }

function initSeed(){
  const gyms = getStore("gyms", null);
  if(!gyms){
    setStore("gyms", [
      {gymId:"G1", name:"ยิม 1", open:"10:00", close:"20:00", courts:6, img:"assets/img/gym1.jpg"},
      {gymId:"G3", name:"ยิม 3", open:"16:00", close:"20:00", courts:11, img:"assets/img/gym3.jpg"}
    ]);
  }
  if(!getStore("courts", null)){
    const g = getStore("gyms", []);
    const courts = [];
    g.forEach(gy=>{
      for(let i=1;i<=gy.courts;i++){
        courts.push({courtId: `${gy.gymId}_C${i}`, gymId: gy.gymId, courtNo:i, active:true});
      }
    });
    setStore("courts", courts);
  }
  if(!getStore("pricing", null)){
    setStore("pricing", {pricePerHour:50, payRequiredFrom:"16:00"});
  }
  if(!getStore("users", null)){
    setStore("users", [
      {userId:"U_ADMIN", name:"ผู้ดูแลระบบ", email:"admin@ku.ac.th", phone:"-", password:"admin", role:"ADMIN"},
      {userId:"U_STAFF", name:"เจ้าหน้าที่สนาม", email:"staff@ku.ac.th", phone:"-", password:"staff", role:"STAFF"}
    ]);
  }
  if(!getStore("bookings", null)) setStore("bookings", []);
  if(!getStore("payments", null)) setStore("payments", []);
}

function getSession(){ return getStore("session", {userId:null}); }
function setSession(userId){ setStore("session", {userId}); }
function currentUser(){
  const s = getSession();
  const users = getStore("users", []);
  return users.find(u=>u.userId===s.userId) || null;
}
function requireLogin(){
  const u = currentUser();
  if(!u){ location.href="index.html"; }
  return u;
}

function renderTopbar(){
  const u = currentUser();
  const el = document.querySelector("#who");
  if(el){
    el.textContent = u ? `${u.name} (${u.role})` : "ยังไม่ได้เข้าสู่ระบบ";
  }
}

function logout(){
  setSession(null);
  location.href="index.html";
}

// ====== Business Rules ======
function timeToMin(t){
  const [h,m]=t.split(":").map(Number);
  return h*60+m;
}
function overlaps(aStart,aEnd,bStart,bEnd){
  return (aStart < bEnd) && (aEnd > bStart);
}
function isWithinGymHours(gym, start, end){
  const s=timeToMin(start), e=timeToMin(end);
  const o=timeToMin(gym.open), c=timeToMin(gym.close);
  return s>=o && e<=c && e>s;
}
function needsPayment(startTime){
  const pricing = getStore("pricing",{payRequiredFrom:"16:00"});
  return timeToMin(startTime) >= timeToMin(pricing.payRequiredFrom);
}
function calcAmount(hours){
  const pricing = getStore("pricing",{pricePerHour:50});
  return pricing.pricePerHour * hours;
}
function bookingConflicts({courtId, date, startTime, endTime}){
  const bookings = getStore("bookings", []);
  const s=timeToMin(startTime), e=timeToMin(endTime);
  return bookings.some(b=>{
    if(b.courtId!==courtId) return false;
    if(b.date!==date) return false;
    if(["CANCELLED"].includes(b.status)) return false;
    return overlaps(s,e,timeToMin(b.startTime), timeToMin(b.endTime));
  });
}

// ====== Actions ======
function login(email, password){
  const users = getStore("users", []);
  const u = users.find(x=>x.email===email && x.password===password);
  if(!u) return {ok:false, msg:"อีเมลหรือรหัสผ่านไม่ถูกต้อง"};
  setSession(u.userId);
  return {ok:true, user:u};
}

function register({name,email,phone,password,studentId}){
  const users = getStore("users", []);
  if(users.some(u=>u.email===email)) return {ok:false, msg:"อีเมลนี้ถูกใช้แล้ว"};
  const user = {userId: uid("U"), name, email, phone, password, role:"USER", studentId: studentId || ""};
  users.push(user);
  setStore("users", users);
  return {ok:true, user};
}

function createBooking({userId, courtId, date, startTime, endTime}){
  if(bookingConflicts({courtId, date, startTime, endTime})){
    return {ok:false, msg:"คอร์ดนี้ถูกจองแล้ว (เวลาทับซ้อน)"};
  }
  const hours = 1;
  const amount = calcAmount(hours);
  const mustPay = needsPayment(startTime);

  const booking = {
    bookingId: uid("B"),
    userId, courtId, date, startTime, endTime,
    hours, amount,
    status: mustPay ? "PENDING_PAY" : "CONFIRMED",
    createdAt: nowISO()
  };

  const bookings = getStore("bookings", []);
  bookings.push(booking);
  setStore("bookings", bookings);

  return {ok:true, booking, mustPay};
}

function markPaid(bookingId, method="QR"){
  const bookings = getStore("bookings", []);
  const b = bookings.find(x=>x.bookingId===bookingId);
  if(!b) return {ok:false, msg:"ไม่พบรายการจอง"};
  b.status = "PAID";
  setStore("bookings", bookings);

  const payments = getStore("payments", []);
  payments.push({
    paymentId: uid("P"),
    bookingId,
    amount: b.amount,
    method,
    status:"PAID",
    referenceNo: uid("REF"),
    paidAt: nowISO()
  });
  setStore("payments", payments);
  return {ok:true};
}