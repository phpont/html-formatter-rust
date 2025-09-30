use std::io::{self, Write};

use html5ever::serialize::SerializeOpts;
use html5ever::serialize::{AttrRef, Serialize, Serializer, TraversalScope};
use html5ever::{local_name, namespace_url, ns, LocalName, QualName};
use html5ever::tendril::TendrilSink; // brings Parser::one into scope
use kuchiki::parse_html;

#[derive(Default)]
struct ElemInfo {
    html_name: Option<LocalName>,
    ignore_children: bool,
}

struct PrettyHtmlSerializer<W: Write> {
    writer: W,
    opts: SerializeOpts,
    stack: Vec<ElemInfo>,
    indent_level: usize,
    indent_str: &'static str,
    last_was_text: bool,
    at_line_start: bool,
}

fn tagname(name: &QualName) -> LocalName {
    match name.ns {
        ns!(html) | ns!(mathml) | ns!(svg) => (),
        _ => (),
    }
    name.local.clone()
}

impl<W: Write> PrettyHtmlSerializer<W> {
    fn new(writer: W, opts: SerializeOpts) -> Self {
        let html_name = match opts.traversal_scope {
            TraversalScope::IncludeNode | TraversalScope::ChildrenOnly(None) => None,
            TraversalScope::ChildrenOnly(Some(ref n)) => Some(tagname(n)),
        };
        PrettyHtmlSerializer {
            writer,
            opts,
            stack: vec![ElemInfo { html_name, ignore_children: false }],
            indent_level: 0,
            indent_str: "  ", // 2 spaces
            last_was_text: false,
            at_line_start: true,
        }
    }

    fn write_indent(&mut self) -> io::Result<()> {
        for _ in 0..self.indent_level {
            self.writer.write_all(self.indent_str.as_bytes())?;
        }
        Ok(())
    }

    fn parent(&mut self) -> &mut ElemInfo {
        if self.stack.is_empty() {
            if self.opts.create_missing_parent {
                self.stack.push(Default::default());
            } else {
                panic!("no parent ElemInfo");
            }
        }
        self.stack.last_mut().unwrap()
    }

    fn write_escaped(&mut self, text: &str, attr_mode: bool) -> io::Result<()> {
        for c in text.chars() {
            match c {
                '&' => self.writer.write_all(b"&amp;"),
                '\u{00A0}' => self.writer.write_all(b"&nbsp;"),
                '"' if attr_mode => self.writer.write_all(b"&quot;"),
                '<' if !attr_mode => self.writer.write_all(b"&lt;"),
                '>' if !attr_mode => self.writer.write_all(b"&gt;"),
                c => self.writer.write_fmt(format_args!("{c}")),
            }?;
        }
        Ok(())
    }
}

impl<W: Write> Serializer for PrettyHtmlSerializer<W> {
    fn start_elem<'a, AttrIter>(&mut self, name: QualName, attrs: AttrIter) -> io::Result<()>
    where
        AttrIter: Iterator<Item = AttrRef<'a>>,
    {
        let html_name = match name.ns {
            ns!(html) => Some(name.local.clone()),
            _ => None,
        };

        if self.parent().ignore_children {
            self.stack.push(ElemInfo { html_name, ignore_children: true });
            return Ok(());
        }

        if !self.at_line_start && !self.last_was_text {
            self.writer.write_all(b"\n")?;
            self.at_line_start = true;
        }
        if self.at_line_start {
            self.write_indent()?;
        }

        self.writer.write_all(b"<")?;
        self.writer.write_all(tagname(&name).as_bytes())?;
        for (attr_name, value) in attrs {
            self.writer.write_all(b" ")?;

            match attr_name.ns {
                ns!() => (),
                ns!(xml) => self.writer.write_all(b"xml:")?,
                ns!(xmlns) => {
                    if attr_name.local != local_name!("xmlns") {
                        self.writer.write_all(b"xmlns:")?;
                    }
                }
                ns!(xlink) => self.writer.write_all(b"xlink:")?,
                _ => (),
            }

            self.writer.write_all(attr_name.local.as_bytes())?;
            self.writer.write_all(b"=\"")?;
            self.write_escaped(value, true)?;
            self.writer.write_all(b"\"")?;
        }
        self.writer.write_all(b">")?;

        let is_void = name.ns == ns!(html)
            && matches!(
                name.local,
                local_name!("area")
                    | local_name!("base")
                    | local_name!("basefont")
                    | local_name!("bgsound")
                    | local_name!("br")
                    | local_name!("col")
                    | local_name!("embed")
                    | local_name!("frame")
                    | local_name!("hr")
                    | local_name!("img")
                    | local_name!("input")
                    | local_name!("keygen")
                    | local_name!("link")
                    | local_name!("meta")
                    | local_name!("param")
                    | local_name!("source")
                    | local_name!("track")
                    | local_name!("wbr")
            );

        self.stack.push(ElemInfo { html_name, ignore_children: is_void });
        if !is_void {
            self.indent_level += 1;
        }

        self.last_was_text = false;
        self.at_line_start = false;
        Ok(())
    }

    fn end_elem(&mut self, name: QualName) -> io::Result<()> {
        let info = match self.stack.pop() {
            Some(info) => info,
            None if self.opts.create_missing_parent => Default::default(),
            _ => panic!("no ElemInfo"),
        };
        if info.ignore_children {
            self.last_was_text = false;
            return Ok(());
        }

        if self.indent_level > 0 {
            self.indent_level -= 1;
        }

        if !self.last_was_text {
            self.writer.write_all(b"\n")?;
            self.write_indent()?;
        }

        self.writer.write_all(b"</")?;
        self.writer.write_all(tagname(&name).as_bytes())?;
        self.writer.write_all(b">")?;

        self.last_was_text = false;
        self.at_line_start = false;
        Ok(())
    }

    fn write_text(&mut self, text: &str) -> io::Result<()> {
        let escape = match self.parent().html_name {
            Some(local_name!("style"))
            | Some(local_name!("script"))
            | Some(local_name!("xmp"))
            | Some(local_name!("iframe"))
            | Some(local_name!("noembed"))
            | Some(local_name!("noframes"))
            | Some(local_name!("plaintext")) => false,

            Some(local_name!("noscript")) => !self.opts.scripting_enabled,
            _ => true,
        };

        if escape {
            self.write_escaped(text, false)?;
        } else {
            self.writer.write_all(text.as_bytes())?;
        }
        self.last_was_text = true;
        self.at_line_start = false;
        Ok(())
    }

    fn write_comment(&mut self, text: &str) -> io::Result<()> {
        if !self.at_line_start && !self.last_was_text {
            self.writer.write_all(b"\n")?;
            self.at_line_start = true;
        }
        if self.at_line_start {
            self.write_indent()?;
        }
        self.writer.write_all(b"<!--")?;
        self.writer.write_all(text.as_bytes())?;
        self.writer.write_all(b"-->")?;
        self.last_was_text = false;
        self.at_line_start = false;
        Ok(())
    }

    fn write_doctype(&mut self, name: &str) -> io::Result<()> {
        if !self.at_line_start && !self.last_was_text {
            self.writer.write_all(b"\n")?;
            self.at_line_start = true;
        }
        if self.at_line_start {
            self.write_indent()?;
        }
        self.writer.write_all(b"<!DOCTYPE ")?;
        self.writer.write_all(name.as_bytes())?;
        self.writer.write_all(b">")?;
        self.last_was_text = false;
        self.at_line_start = false;
        Ok(())
    }

    fn write_processing_instruction(&mut self, target: &str, data: &str) -> io::Result<()> {
        if !self.at_line_start && !self.last_was_text {
            self.writer.write_all(b"\n")?;
            self.at_line_start = true;
        }
        if self.at_line_start {
            self.write_indent()?;
        }
        self.writer.write_all(b"<?")?;
        self.writer.write_all(target.as_bytes())?;
        self.writer.write_all(b" ")?;
        self.writer.write_all(data.as_bytes())?;
        self.writer.write_all(b">")?;
        self.last_was_text = false;
        self.at_line_start = false;
        Ok(())
    }
}

/// Format HTML input into a pretty-indented string.
pub fn format_html(input: &str) -> io::Result<String> {
    let document = parse_html().one(input.to_owned());
    let opts = SerializeOpts {
        scripting_enabled: true,
        traversal_scope: TraversalScope::IncludeNode,
        create_missing_parent: false,
    };
    let mut out = Vec::<u8>::new();
    {
        let mut serializer = PrettyHtmlSerializer::new(&mut out, opts);
        Serialize::serialize(&document, &mut serializer, TraversalScope::IncludeNode)?;
    }
    out.write_all(b"\n")?;
    Ok(String::from_utf8(out).unwrap_or_default())
}
