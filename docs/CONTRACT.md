# Luma Life OS integration contract

Brand: Luma (personal life OS). Warm ivory, dark ink, butter yellow primary accent, sage/lavender/apricot semantic accents. Calm personal studio rather than enterprise dashboard. Manrope font, Phosphor icons, no emoji decoration, restrained motion, accessible keyboard interactions and mobile layouts.

File ownership: frontend pane w2:p5 owns frontend/; backend pane w2:p6 owns backend/; lead w2:p1 owns everything else. Communicate through Herdr CLI. No agent should commit/push or edit another owner's files without coordinating. Lead owns git and integration. Python 3.12 target; backend agent may install uv into ~/.local/bin if needed.

## API (prefix /api)

Frontend Vite proxy /api -> localhost:8000. Backend FastAPI port 8000.
Single-owner app with credential auth when configured; local demo explicitly enabled. GET /api/state returns seeded persistent state with keys tasks, events, habits, books, measurements, workouts, stickers, wishlist, focus_sessions, profile. Each item has string id. Date strings ISO; times timezone-aware.
Generic CRUD: POST /api/{collection} JSON object -> created item; PATCH /api/{collection}/{id} -> updated item; DELETE -> 204. Backend validates typed collections and rejects arbitrary fields. GET /api/state includes all. POST /api/habits/{id}/checkin {date: YYYY-MM-DD} toggles that day and returns updated habit. Frontend should use exact shapes below. Additional fields permitted only coordinated.

Task: id,title,completed:boolean,priority:'low'|'medium'|'high',due_date:string|null,category:string
Event: id,title,start:string,end:string,source:'local'|'google',color:string
Habit: id,title,color:string,days:string[]
Book: id,title,author,pages:number,total_pages:number,color:string,status:'reading'|'finished'|'wishlist'
Measurement: id,date:string,waist:number,hips:number,glutes:number (centimeters)
Workout: id,date:string,title:string,duration:number (minutes)
Sticker: id,title,content,color:'butter'|'sage'|'lavender'|'peach'|'blue',x:number,y:number,rotation:number
Wishlist item: id,title,query:string,max_price:number,category:string
Focus session: id,started_at:string,duration:number,completed:boolean
Profile: name:string,city:string,reading_goal:number

GET /api/weather -> {temperature:number|null,condition:string,city:string,source:'live'|'demo'|'unavailable'}
GET /api/integrations -> array {id,name,status:'connected'|'not_configured'|'demo',description}
POST /api/integrations/{google|notion}/sync -> honest result; disabled without credentials.
GET /api/shopping/recommendations -> array {id,title,price,currency,source,url,image?,reason,is_demo:boolean} (never pretend sample listings are current).
POST /api/assistant/chat {message:string,conversation_id?:string} -> {message:string,conversation_id:string,actions:[],approval?:{id,summary},mode:'demo'|'live'}; actions must report actual results. Approval POST /api/assistant/approve {approval_id,approved:boolean} -> same result. GET /api/assistant/status exposes mode/model/configured capabilities.
WS /api/voice for audio/realtime bridge when configured; client browser speech recognition fallback must be labelled. Backend agent documents wire protocol.
Authentication: GET /api/auth/status -> {authenticated, demo_mode}; POST /api/auth/login {password} -> secure httponly session; POST /api/auth/logout. Local demo uses explicit config, production fails closed. Frontend shows login when 401.

Realistic sample data for Prague user Daniella. Mark demo content in UI. Persist backend to PostgreSQL (pgvector) in Docker, SQLite convenience allowed for credential-free local dev. No frontend fallback that reports backend writes successful while silently local-only.
