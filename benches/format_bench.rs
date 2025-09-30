use criterion::{criterion_group, criterion_main, BatchSize, Criterion};

fn big_html() -> String {
    let base = r#"<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>Bench</title><style>body{margin:0}</style></head><body><div id=\"app\"></div><script>var x = 1 + 2; console.log(x);</script>"#;
    let mut s = String::with_capacity(5_000_000);
    s.push_str(base);
    for i in 0..10_000 {
        // produce many small nodes to stress parser/serializer
        s.push_str("<section class='x'><h1>");
        s.push_str(&i.to_string());
        s.push_str("</h1><p>Lorem ipsum dolor sit amet &amp; co.</p></section>");
    }
    s.push_str("</body></html>");
    s
}

fn bench_format(c: &mut Criterion) {
    let mut group = c.benchmark_group("format_html");
    group.sample_size(10);
    group.bench_function("large_document", |b| {
        b.iter_batched(
            || big_html(),
            |input| {
                let out = htmlfmt::format_html(&input).expect("format ok");
                criterion::black_box(out);
            },
            BatchSize::SmallInput,
        )
    });
    group.finish();
}

criterion_group!(benches, bench_format);
criterion_main!(benches);
