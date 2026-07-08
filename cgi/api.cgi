#!/usr/bin/env perl
use strict;
use warnings;
use CGI qw(:standard);
use JSON qw(encode_json);
use File::Copy qw(copy);
use File::Basename qw(dirname fileparse);
use Cwd qw(abs_path);
use FindBin qw($RealBin);

eval { require XML::LibXML; 1 } or do {
    print header(-type => 'application/json', -status => '500 Internal Server Error');
    print encode_json({ ok => JSON::false, error => 'XML::LibXML is required' });
    exit;
};

my $ROOT = abs_path(dirname($RealBin));
my $OPML_FILE = $ENV{FAVORITES_OPML} || "$ROOT/favorites.opml";
my $BACKUP_DIR = "$ROOT/backups";
my $MAX_BODY = 2 * 1024 * 1024;

my $cgi = CGI->new;
my $action = scalar $cgi->param('action') // '';

my $post_body = '';
if (uc($ENV{REQUEST_METHOD} // '') eq 'POST') {
    my $length = $ENV{CONTENT_LENGTH} // 0;
    if ($length > 0) {
        read STDIN, $post_body, $length;
    }
}

if ($action eq 'load') {
    handle_load();
}
elsif ($action eq 'save' && uc($ENV{REQUEST_METHOD} // '') eq 'POST') {
    handle_save($post_body);
}
else {
    respond_json(400, { ok => JSON::false, error => 'Unknown or invalid action' });
}

sub handle_load {
    unless (-f $OPML_FILE) {
        print header(-type => 'application/json', -status => '404 Not Found');
        print encode_json({ ok => JSON::false, error => 'favorites.opml not found' });
        return;
    }

    open my $fh, '<:encoding(UTF-8)', $OPML_FILE
        or respond_json(500, { ok => JSON::false, error => "Cannot read OPML: $!" });
    local $/;
    my $xml = <$fh>;
    close $fh;

    print header(-type => 'application/xml; charset=utf-8', -charset => 'utf-8');
    print $xml;
}

sub handle_save {
    my ($xml) = @_;
    my $length = length($xml // '');
    if ($length > $MAX_BODY) {
        respond_json(413, { ok => JSON::false, error => 'Request body too large' });
        return;
    }

    unless (defined $xml && $xml ne '') {
        respond_json(400, { ok => JSON::false, error => 'Empty request body' });
        return;
    }

    if ($xml =~ /<!DOCTYPE|<!ENTITY/i) {
        respond_json(400, { ok => JSON::false, error => 'DOCTYPE and entities are not allowed' });
        return;
    }

    my $doc;
    eval {
        my $parser = XML::LibXML->new();
        $parser->no_network(1);
        $parser->expand_entities(0);
        $doc = $parser->parse_string($xml);
        1;
    } or do {
        my $err = $@ || 'Invalid XML';
        $err =~ s/\s+$//;
        respond_json(400, { ok => JSON::false, error => $err });
        return;
    };

    my ($opml) = $doc->findnodes('/opml');
    unless ($opml && $opml->getAttribute('version') eq '1.0') {
        respond_json(400, { ok => JSON::false, error => 'Root element must be <opml version="1.0">' });
        return;
    }
    unless ($doc->findnodes('/opml/head') && $doc->findnodes('/opml/body')) {
        respond_json(400, { ok => JSON::false, error => 'OPML must contain <head> and <body>' });
        return;
    }

    unless (-d $BACKUP_DIR) {
        mkdir $BACKUP_DIR or respond_json(500, { ok => JSON::false, error => "Cannot create backup dir: $!" });
    }

    my $backup_name;
    if (-f $OPML_FILE) {
        my ($sec, $min, $hour, $mday, $mon, $year) = localtime;
        $backup_name = sprintf(
            'favorites.opml.%04d-%02d-%02d_%02d%02d%02d',
            $year + 1900, $mon + 1, $mday, $hour, $min, $sec
        );
        my $backup_path = "$BACKUP_DIR/$backup_name";
        copy($OPML_FILE, $backup_path)
            or respond_json(500, { ok => JSON::false, error => "Backup failed: $!" });
    }

    my $tmp = "$OPML_FILE.tmp";
    my $formatted = $doc->toString(1);
    $formatted =~ s/\A<\?xml[^?]*\?\>\s*//;

    open my $out, '>:encoding(UTF-8)', $tmp
        or respond_json(500, { ok => JSON::false, error => "Cannot write temp file: $!" });
    print {$out} $formatted;
    close $out or respond_json(500, { ok => JSON::false, error => "Cannot close temp file: $!" });

    rename $tmp, $OPML_FILE
        or respond_json(500, { ok => JSON::false, error => "Cannot replace OPML file: $!" });

    respond_json(200, {
        ok      => JSON::true,
        backup  => $backup_name ? "backups/$backup_name" : undef,
    });
}

sub respond_json {
    my ($status, $payload) = @_;
    my $code = $status;
    $code =~ s/ .*//;
    print header(-type => 'application/json; charset=utf-8', -charset => 'utf-8', -status => $status);
    print encode_json($payload);
    exit;
}
