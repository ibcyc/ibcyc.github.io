我希望掃一眼 Git 歷史，就能知道每筆提交改了哪個行為、哪塊功能，或是哪次版本。

**所有 Git commit 訊息一律使用英文，包含標題與正文。** 一筆提交寫清楚一件事。

## 格式

1. 標題使用 `<type>: <summary>`。前綴用小寫，例如 `fix:`、`feat:` 或 `docs:`。冒號後用小寫動詞開頭。
2. 標題後空一行，用 `- ` 條列主要改動。每個項目以大寫英文字母開頭。提到驗證時，寫實際執行的檢查和結果。
3. 只有需要補充背景、原因或影響時，才在整份條列後空一行，加一小段英文說明。

## 範例

```text
fix: make long character menus scroll

- Keep menu rows at their normal height.
- Limit the height of the menu opened by dropping a picture.
- Add a self-test that checks scrolling with 40 rows.
```

### 有補充說明

```text
fix: make long character menus scroll

- Keep menu rows at their normal height.
- Limit the height of the menu opened by dropping a picture.
- Add a self-test that checks scrolling with 40 rows.

The cutout tool's Add menu used a fixed height for the whole list.
With many saved characters, the rows shrank until they overlapped.
```
