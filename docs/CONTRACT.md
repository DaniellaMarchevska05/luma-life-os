# Luma Life OS integration contract

Brand: Luma (personal life OS). Milk paper, blush, dark plum ink, editorial Cormorant Garamond and Great Vibes display type, Manrope controls, Phosphor icons. Romantic stationery and tactile scrapbook artwork follow the supplied references. Keyboard access, readable functional labels and responsive layouts remain required.

Coordination uses Herdr CLI and disjoint file ownership. Lead owns integration, git, styles, Board/NotePaper/geometry/Focus components, assets and root tests/docs. Frontend pane w2:p5 owns App, Editor, shared types, BookCover and WishlistView. Backend pane w2:p6 owns backend/. Ownership transfers are explicitly coordinated. Python 3.12 target.

## API (prefix /api)

Frontend Vite proxy /api -> localhost:8000. Backend FastAPI port 8000.
Single-owner app with credential auth when configured; local demo explicitly enabled. GET /api/state returns seeded persistent state with keys tasks, events, habits, books, measurements, workouts, stickers, wishlist, focus_sessions, profile. Each item has string id. Date strings ISO; times timezone-aware.
Generic CRUD: POST /api/{collection} JSON object -> created item; PATCH /api/{collection}/{id} -> updated item; DELETE -> 204. Backend validates typed collections and rejects arbitrary fields. GET /api/state includes all. POST /api/habits/{id}/checkin {date: YYYY-MM-DD} toggles that day and returns updated habit. Frontend should use exact shapes below. Additional fields permitted only coordinated.

Task: id,title,completed:boolean,priority:'low'|'medium'|'high',due_date:string|null,category:string
Event: id,title,start:string,end:string,source:'local'|'google',color:string
Habit: id,title,color:string,days:string[]
Book: id,title,author,pages:number,total_pages:number,color:string,text_color:hex6 (default #292329),status:'reading'|'finished'|'wishlist'
Measurement: id,date:string,waist:number,hips:number,glutes:number (centimeters)
Workout: id,date:string,title:string,duration:number (minutes)
Sticker: id,title,content,color:'butter'|'sage'|'lavender'|'peach'|'blue',x:number,y:number,rotation:number,shape:'rectangle'|'rounded'|'circle'|'ticket' (default rectangle),width:integer140..360 (default180)
Wishlist item: id,title,query:string,max_price:number|null (default null/no budget),category:string,url:string,image_url:string
Focus session: id,started_at:string,duration:number,completed:boolean
Profile: name:string,city:string,reading_goal:number,weekly_workout_goal:integer0..21 (default3)

GET /api/weather -> {temperature:number|null,condition:string,city:string,source:'live'|'demo'|'unavailable'}
GET /api/integrations -> array {id,name,status:'connected'|'not_configured'|'demo',description}
POST /api/integrations/{google|notion}/sync -> honest result; disabled without credentials.
GET /api/shopping/recommendations?wish_id=optional -> array {id,title,price,currency,source,url,image?,image_index?,image_alt?,reason,is_demo:boolean,wishlist_id,wishlist_title,query}. Unknown wish returns404, unmatched query returns[]. Results match a specific wish; no unrelated category fallback. Six representative fictional entries have photo-sheet indices:0 tree,1 Christmas pillow,2 mug,3 lamp,4 cardigan,5 bag. Only the six pictured fictional products are included; unsupported wishes receive an empty list. Never pretend sample listings are current.

Legacy JSON is hydrated with new defaults on read without rewriting stored records. URL fields accept omitted/null as empty; nonempty values must be safe absolute HTTP(S), without embedded credentials/whitespace/backslashes. The backend does not fetch these user URLs. Existing saved note coordinates remain unchanged. New-note placement measures the final rendered shape, width and content. Frontend focus/break settings are browser-local; only completed focus sessions enter server totals.
POST /api/assistant/chat {message:string,conversation_id?:string} -> {message:string,conversation_id:string,actions:[],approval?:{id,summary},mode:'demo'|'live'}; actions must report actual results. Approval POST /api/assistant/approve {approval_id,approved:boolean} -> same result. GET /api/assistant/status exposes mode/model/configured capabilities.
WS /api/voice for audio/realtime bridge when configured; client browser speech recognition fallback must be labelled. Backend agent documents wire protocol.
Authentication: GET /api/auth/status -> {authenticated, demo_mode}; POST /api/auth/login {password} -> secure httponly session; POST /api/auth/logout. Local demo uses explicit config, production fails closed. Frontend shows login when 401.

Realistic sample data for Prague user Daniella. Mark demo content in UI. Persist backend to PostgreSQL (pgvector) in Docker, SQLite convenience allowed for credential-free local dev. No frontend fallback that reports backend writes successful while silently local-only.
