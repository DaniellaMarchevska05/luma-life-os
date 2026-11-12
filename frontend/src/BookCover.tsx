import { Asterisk } from "@phosphor-icons/react";
import { resolveColor } from "./colors";
import type { Book } from "./types";

export default function BookCover({
  book,
}: {
  book: Pick<Book, "title" | "author" | "color" | "text_color">;
}) {
  const textColor =
    book.text_color && /^#[0-9a-f]{6}$/i.test(book.text_color)
      ? book.text_color
      : "#292329";
  return (
    <div
      className="book-cover"
      style={{ backgroundColor: resolveColor(book.color), color: textColor }}
    >
      <span className="book-cover-author" style={{ color: "inherit" }}>
        {book.author || "Author name"}
      </span>
      <strong className="book-cover-title" style={{ color: "inherit" }}>
        {book.title || "Your next chapter"}
      </strong>
      <div className="book-art" style={{ color: "inherit" }}>
        <Asterisk size={60} weight="thin" />
      </div>
      <span className="book-cover-bottom" style={{ color: "inherit" }}>
        A WORLD BETWEEN PAGES
      </span>
    </div>
  );
}
