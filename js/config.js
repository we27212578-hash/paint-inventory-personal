// 自用版的 Supabase 連線設定。Publishable key 可以公開，資料由資料庫的權限規則（RLS）保護。
// 兩個值都留空時，網站只能以試用模式開啟。
export const SUPABASE_URL = '';
export const SUPABASE_KEY = '';
export const IMAGE_BUCKET = 'paint-images';

// 作業版的資料庫。只有「從作業版搬資料」會用到，而且只讀取、不寫入。
export const HOMEWORK_URL = 'https://yihtuduefmdeaqkfbhbs.supabase.co';
export const HOMEWORK_KEY = 'sb_publishable__lEftegHlbUMc6PWBoTSzQ_eKxoKXsb';
