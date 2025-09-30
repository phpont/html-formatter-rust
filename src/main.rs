use std::io::{self, Read, Write};

fn main() -> io::Result<()> {
    let mut input = String::new();
    io::stdin().read_to_string(&mut input)?;
    let formatted = htmlfmt::format_html(&input)?;
    let mut stdout = io::BufWriter::new(io::stdout());
    stdout.write_all(formatted.as_bytes())?;
    stdout.flush()?;
    Ok(())
}
