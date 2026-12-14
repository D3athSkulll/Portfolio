---
title: 15. Full-text search
---

*Video: [Full text search using Elasticsearch for blazingly fast search](https://www.youtube.com/watch?v=7_sovzAhRSM) (32 min)*

It is 2005. You are a software engineer at an e-commerce company that is growing fast on the back of the dot-com boom. Your task: an API that takes what a user types and returns relevant products out of about 5,000. In a relational database, you write this:

```text
SELECT * FROM products
WHERE name ILIKE '%laptop%'
   OR description ILIKE '%laptop%';
```

`ILIKE` is a case-insensitive match, and each `%` stands for any characters before or after. Customers search for *laptop*, get a few results, and life is simple.

Then the company grows to **millions** of products. The query that answered in 50 milliseconds now takes 30 seconds. Customers are frustrated, so is your manager, and speed is not even the whole request any more:

- **Relevance.** A search for *laptop* should show a MacBook Pro before a laptop bag.
- **Typo tolerance.** Shoppers in a hurry during a sale type *labtop*. They should still find laptops.

Faster, more relevant, and not broken by typos. These are the needs that brought in search engines such as **Elasticsearch**.

This chapter comes in two parts:

- this one: why a plain query struggles, the inverted index and relevance scoring;
- [15.1](./15.1-search-in-practice.md): the video's demo, and what Postgres can do on its own.

## The database as a librarian

Picture your relational database as a librarian with one fatal flaw. Ask for books about **machine learning**, and the librarian walks every shelf, opening every book in turn. *Harry Potter and the Philosopher's Stone*: no. *Game of Thrones*: no. *Introduction to Machine Learning*: yes. And on through the rest. In a library with 10 million or a billion books, that takes hours or days.

The second flaw: the librarian has **no idea of relevance**. One match may be a book titled *Introduction to Machine Learning*. Another may be a book on something else that mentions the phrase once on its last page. The librarian hands you both, in any order, and might hand you the wrong one first.

That is exactly what `ILIKE '%…%'` does. It **scans every row**, examines every text field and matches character by character. It is thorough and slow, and the best result may be sitting at position 1,000 or 10,000.

<div class="prose-diagram"><img src="./images/15-scan-vs-index.svg" alt="From the video: a pattern match reads every book in turn; an index of words leads straight to the books that contain them" /></div>

Around 2005 the information explosion was under way: Google indexing billions of web pages, Amazon cataloguing millions of products, LinkedIn indexing millions of profiles. None of them could keep a user waiting 30 seconds; by today's standards even 2 seconds is a very long time. The answer already existed. Researchers had been working on **information retrieval** since the 1960s.

## The inverted index

The key idea: instead of searching through documents to find a term, **flip the problem around**. When a book arrives at the library, before it goes on the shelf, note every word in it. Keep an index keyed by **word**, listing which books use it and where.

```text
Card: "machine"
- "Introduction to Machine Learning" (page 1, 15, 23)
- "The Machine Age"                  (page 5, 89)
- "Coffee Machine Manual"            (page 1)

Card: "learning"
- "Introduction to Machine Learning" (page 1, 16, 24)
- "Learning to Cook"                 (page 3, 12)
- "Deep Learning Fundamentals"       (page 2, 45, 67)
```

(A real book about machine learning would use those words hundreds of times; three pages each keeps the example small.)

Ordinarily you go from a document to its words. Here you go **from a word to its documents**. That inversion is the whole trick, and why it is called an **inverted index**. Now the librarian reads two cards and never touches the shelves.

<div class="prose-diagram"><img src="./images/15-inverted-index.svg" alt="From the video: the words machine and learning each point to the books and pages that contain them" /></div>

**Elasticsearch** is built on this. It did not invent it: underneath is **Apache Lucene**, a text search library based on inverted indexes that many search tools use. Elasticsearch is not the only option either; relational databases such as Postgres now have full-text search too.

## Relevance scoring

The index buys speed. It also makes **ranking** possible. *Introduction to Machine Learning* has the term in its **title**, which is a strong sign, and uses it often, which is another, so it comes first. *The Machine Age* has it in the title but uses it less, so second. The coffee machine manual comes third.

The algorithm Elasticsearch uses is called **BM25**. The factors the video lists:

| Factor | Question | Effect |
| --- | --- | --- |
| **Term frequency** | how often does the term appear in this document? | more is better |
| **Document frequency** | in how many documents does it appear at all? | rarer terms count for more |
| **Document length** | is this a short text or a long book? | a match in a short one means more |
| **Field boosting** | where did it match? | title over description over content |

<div class="prose-diagram"><img src="./images/15-ranking.svg" alt="From the video: term frequency, document frequency, document length and field boosting combine into a relevance score that orders the results" /></div>

**Field boosting** is one you set yourself, in the query. Elasticsearch has a JSON-based query language, the **Query DSL**, with many options for this kind of tuning.

> [!NOTE]
> Strictly, BM25 is the first three. It also flattens term frequency, so that the hundredth mention adds far less than the second. Field boosting is a weight applied on top, per field.

The advice from the video: you do not need the theory to use this well. Know that the tool exists and when to reach for it, read the documentation, and learn the internals if they interest you, or if you are building a search engine.

## What it is used for

**Type-ahead search**: suggestions that appear as you type, as on Amazon or Google.

**Typo tolerance**: type *what is trading today* into Google and it still suggests *what is trending today*, inferring the query you meant. (Nobody outside Google knows exactly what Google runs; this shows the kind of behaviour.)

**Logs.** Elasticsearch is also a standard place to put them, in the **ELK stack**: **Elasticsearch**, **Logstash** and **Kibana**, for collecting, searching, analysing and visualising logs.

That gives a practical rule for a search feature. Use **Postgres full-text search**, or **Elasticsearch** if your company already runs it, for instance as part of ELK.

A request in the Query DSL with all three ideas in it (my example, not run):

```json
{
  "query": {
    "multi_match": {
      "query": "labtop",
      "fields": ["name^3", "description"],
      "fuzziness": "AUTO"
    }
  }
}
```

`^3` boosts matches in `name` threefold, and `fuzziness` is what lets *labtop* match *laptop*. Elasticsearch does not forgive typos unless you ask it to, as here.

Next: [15.1](./15.1-search-in-practice.md), the demo and Postgres's own search.
