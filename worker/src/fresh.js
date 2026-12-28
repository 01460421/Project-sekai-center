/* 讀自己網站上的資料檔用。那些檔的 Cache-Control 是一年不變（網頁那邊靠 ?v= 換版本），Worker 直接抓沒有版本的網址，
   有的節點會一直回好幾天前的舊檔，同一句查詢在不同地方答案就不一樣。網址帶上小時，每小時一定換一份。 */
export const hourly = (u, now = Date.now()) => u + (u.includes('?') ? '&' : '?') + 'h=' + Math.floor(now / 36e5);
