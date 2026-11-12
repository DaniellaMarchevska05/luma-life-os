import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import {
  ArrowUpRight,
  CaretDown,
  DotsThree,
  Image as ImageIcon,
  Plus,
  ShoppingBag,
} from "@phosphor-icons/react";
import { api, safeUrl } from "./api";
import type { Recommendation, Wish } from "./types";

function SavedImage({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState(false);
  const source = url ? safeUrl(url) : undefined;
  return source && !failed ? (
    <img
      src={source}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  ) : (
    <>
      <ShoppingBag size={36} weight="thin" />
      {failed && <span className="small">Image unavailable</span>}
    </>
  );
}
function SampleImage({ item }: { item: Recommendation }) {
  const index = item.image_index;
  const [failed, setFailed] = useState(false);
  if (Number.isInteger(index) && index != null && index >= 0 && index <= 5) {
    return (
      <div
        className="wish-find-image sample-image"
        aria-hidden="true"
        data-image-index={index}
        style={
          {
            "--sample-column": index % 3,
            "--sample-row": Math.floor(index / 3),
          } as CSSProperties
        }
      />
    );
  }
  const image = item.image ? safeUrl(item.image) : undefined;
  return (
    <div className="wish-find-image" aria-hidden="true">
      {image && !failed ? (
        <img
          src={image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <ImageIcon size={26} weight="thin" />
      )}
    </div>
  );
}
function WishCard({
  wish,
  onEdit,
}: {
  wish: Wish;
  onEdit: (wish: Wish) => void;
}) {
  const [open, setOpen] = useState(false);
  const [recommendations, setRecommendations] = useState<Recommendation[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || recommendations) return;
    let active = true;
    api<Recommendation[]>(
      `/shopping/recommendations?wish_id=${encodeURIComponent(wish.id)}`,
    )
      .then((items) => {
        if (active) {
          setRecommendations(items);
          setError("");
        }
      })
      .catch((cause) => {
        if (active)
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load finds for this wish.",
          );
      });
    return () => {
      active = false;
    };
  }, [open, recommendations, wish.id, attempt]);
  const bookmark = wish.url ? safeUrl(wish.url) : undefined;
  return (
    <article className="wish-card">
      <div className="wish-main">
        <div className="wish-art">
          <SavedImage key={wish.image_url ?? ""} url={wish.image_url} />
        </div>
        <div className="wish-copy">
          <span className="small-label">{wish.category || "Unsorted"}</span>
          <h3>{wish.title}</h3>
          <p className="wish-query">{wish.query}</p>
          <div className="wish-footer">
            <span>
              {wish.max_price != null
                ? `Up to €${wish.max_price.toLocaleString("en-GB")}`
                : "No budget set"}
            </span>
            <button
              className="icon-button"
              aria-label={`Edit wish ${wish.title}`}
              onClick={() => onEdit(wish)}
            >
              <DotsThree size={24} />
            </button>
          </div>
          {bookmark && (
            <a
              className="wish-bookmark text-button"
              href={bookmark}
              target="_blank"
              rel="noreferrer"
            >
              Revisit saved link <ArrowUpRight size={16} />
            </a>
          )}
        </div>
      </div>
      <details
        className="wish-finds"
        name="wishlist-finds"
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>
          <span>
            {recommendations?.some((item) => !item.is_demo)
              ? "Finds"
              : "Sample finds"}{" "}
            for {wish.title}
          </span>
          <CaretDown size={16} />
        </summary>
        <div className="wish-finds-content">
          <p className="small muted">Looking for: {wish.query}</p>
          {(!recommendations ||
            recommendations.some((item) => item.is_demo)) && (
            <p className="small muted">
              Sample inspiration, not live offers. Prices and availability are
              not verified.
            </p>
          )}
          {error ? (
            <div className="error" role="alert">
              {error}
              <button
                className="text-button"
                onClick={() => {
                  setError("");
                  setAttempt((value) => value + 1);
                }}
              >
                Retry finds
              </button>
            </div>
          ) : !recommendations ? (
            <div className="wish-finds-loading" role="status">
              <span className="skeleton" />
              Finding ideas for this wish…
            </div>
          ) : recommendations.length === 0 ? (
            <div className="empty">
              <p>No matching finds for “{wish.query}” yet.</p>
              <span className="small muted">
                Try a more specific description or revisit your saved link.
              </span>
            </div>
          ) : (
            <div className="wish-find-list">
              {recommendations.map((item) => (
                <article className="wish-find" key={item.id}>
                  <SampleImage item={item} />
                  <div className="wish-find-copy">
                    <span className="small-label">
                      {item.is_demo ? "SAMPLE FIND" : item.source}
                    </span>
                    <h4>{item.title}</h4>
                    <p>{item.reason}</p>
                    <div className="wish-find-footer">
                      <strong>
                        {new Intl.NumberFormat("en-GB", {
                          style: "currency",
                          currency: item.currency || "EUR",
                        }).format(item.price)}
                      </strong>
                      {safeUrl(item.url) && (
                        <a
                          className="text-button"
                          href={safeUrl(item.url)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {item.is_demo ? "Search Vinted" : "View listing"}
                          <ArrowUpRight size={16} />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </details>
    </article>
  );
}
export default function WishlistView({
  wishes,
  onEdit,
  onAdd,
}: {
  wishes: Wish[];
  onEdit: (wish: Wish) => void;
  onAdd: () => void;
}) {
  const groups = new Map<string, Wish[]>();
  for (const wish of wishes) {
    const category = wish.category.trim() || "Unsorted";
    groups.set(category, [...(groups.get(category) ?? []), wish]);
  }
  if (!wishes.length)
    return (
      <div className="empty">
        <ShoppingBag size={28} />
        <p>A considered wishlist. Only the things you love.</p>
        <button className="button secondary" onClick={onAdd}>
          <Plus size={16} />
          Add a wish
        </button>
      </div>
    );
  return (
    <div className="wishlist-view">
      {[...groups.entries()].map(([category, items]) => (
        <section className="wishlist-category" key={category}>
          <div className="section-heading">
            <h2>{category}</h2>
            <span className="small muted">
              {items.length} {items.length === 1 ? "wish" : "wishes"}
            </span>
          </div>
          <div className="wishlist-items">
            {items.map((wish) => (
              <WishCard
                key={JSON.stringify([
                  wish.id,
                  wish.title,
                  wish.query,
                  wish.max_price ?? null,
                ])}
                wish={wish}
                onEdit={onEdit}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
